import json
import logging
import os
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, List, Optional
from urllib.parse import urlparse

import bcrypt
import cloudinary
import cloudinary.uploader
import psycopg2
from psycopg2.extras import Json, RealDictCursor
from fastapi import BackgroundTasks, FastAPI, HTTPException, Depends, File, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from fastapi.staticfiles import StaticFiles
from jose import jwt, JWTError
from pydantic import BaseModel, Field, field_validator
from pywebpush import WebPushException, webpush

logger = logging.getLogger(__name__)
DB_HOST = os.getenv("DB_HOST", "db")
DB_NAME = os.getenv("POSTGRES_DB")
DB_USER = os.getenv("POSTGRES_USER")
DB_PASS = os.getenv("POSTGRES_PASSWORD")
DATABASE_URL = os.getenv("DATABASE_URL", "").strip()
SECRET_KEY = os.getenv("SECRET_KEY", "")
ALGORITHM = "HS256"
ADMIN_USERNAME = os.getenv("ADMIN_USERNAME", "admin")
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "")
CLOUDINARY_CLOUD_NAME = os.getenv("CLOUDINARY_CLOUD_NAME", "")
CLOUDINARY_API_KEY = os.getenv("CLOUDINARY_API_KEY", "")
CLOUDINARY_API_SECRET = os.getenv("CLOUDINARY_API_SECRET", "")
VAPID_PUBLIC_KEY = os.getenv("VAPID_PUBLIC_KEY", "").strip()
VAPID_PRIVATE_KEY = os.getenv("VAPID_PRIVATE_KEY", "").strip()
VAPID_SUBJECT = os.getenv("VAPID_SUBJECT", "").strip()
FRONTEND_ORIGINS = [
    origin.strip()
    for origin in os.getenv("FRONTEND_ORIGINS", "*").split(",")
    if origin.strip()
]

app = FastAPI(title="Order API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=FRONTEND_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)
oauth2 = OAuth2PasswordBearer(tokenUrl="/api/admin/login")

UPLOAD_DIR = Path("/app/uploads")
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")


@app.get("/health")
def health_check():
    return {"status": "ok"}


def configure_cloudinary():
    if not all((CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET)):
        raise HTTPException(
            503,
            "Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.",
        )
    cloudinary.config(
        cloud_name=CLOUDINARY_CLOUD_NAME,
        api_key=CLOUDINARY_API_KEY,
        api_secret=CLOUDINARY_API_SECRET,
        secure=True,
    )


def get_conn():
    if DATABASE_URL:
        return psycopg2.connect(
            DATABASE_URL,
            cursor_factory=RealDictCursor,
            sslmode="require",
        )
    connection_options = {
        "host": DB_HOST,
        "dbname": DB_NAME,
        "user": DB_USER,
        "password": DB_PASS,
        "cursor_factory": RealDictCursor,
    }
    return psycopg2.connect(**connection_options)


@app.on_event("startup")
def create_admin():
    if not SECRET_KEY or not ADMIN_PASSWORD:
        raise RuntimeError("SECRET_KEY and ADMIN_PASSWORD environment variables are required")
    conn = get_conn()
    cur = conn.cursor()
    cur.execute("DROP INDEX IF EXISTS admins_email_lower_idx")
    cur.execute("ALTER TABLE admins DROP COLUMN IF EXISTS email")
    cur.execute("ALTER TABLE admins DROP COLUMN IF EXISTS is_verified")
    cur.execute("ALTER TABLE admins DROP COLUMN IF EXISTS verification_token_hash")
    cur.execute("ALTER TABLE admins DROP COLUMN IF EXISTS verification_expires_at")
    cur.execute("ALTER TABLE admins DROP COLUMN IF EXISTS verification_sent_at")
    cur.execute("ALTER TABLE admins ALTER COLUMN username TYPE VARCHAR(50)")
    cur.execute(
        "ALTER TABLE products ADD COLUMN IF NOT EXISTS category VARCHAR(100) NOT NULL DEFAULT 'Other'"
    )
    cur.execute(
        "ALTER TABLE products ADD COLUMN IF NOT EXISTS image_urls JSONB NOT NULL DEFAULT '[]'::jsonb"
    )
    cur.execute(
        """UPDATE products SET image_urls=jsonb_build_array(image_url)
           WHERE image_url IS NOT NULL AND image_url <> ''
             AND image_urls='[]'::jsonb"""
    )
    cur.execute(
        """CREATE TABLE IF NOT EXISTS delivery_areas (
               id SERIAL PRIMARY KEY,
               name VARCHAR(100) UNIQUE NOT NULL,
               fee NUMERIC(10, 2) NOT NULL CHECK (fee >= 0),
               is_active BOOLEAN NOT NULL DEFAULT TRUE
           )"""
    )
    cur.execute(
        """CREATE TABLE IF NOT EXISTS push_subscriptions (
               endpoint TEXT PRIMARY KEY,
               subscription JSONB NOT NULL,
               admin_username VARCHAR(50) NOT NULL,
               created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
           )"""
    )
    cur.execute("ALTER TABLE orders ADD COLUMN IF NOT EXISTS area_name VARCHAR(100)")
    cur.execute(
        "ALTER TABLE orders ADD COLUMN IF NOT EXISTS stock_deducted BOOLEAN NOT NULL DEFAULT TRUE"
    )
    cur.execute(
        """SELECT data_type FROM information_schema.columns
           WHERE table_name='orders' AND column_name='created_at'"""
    )
    created_at_type = cur.fetchone()
    if created_at_type and created_at_type["data_type"] == "timestamp without time zone":
        cur.execute(
            """ALTER TABLE orders ALTER COLUMN created_at TYPE TIMESTAMPTZ
               USING created_at AT TIME ZONE 'UTC'"""
        )
    cur.execute("ALTER TABLE orders ALTER COLUMN stock_deducted SET DEFAULT FALSE")
    cur.execute("UPDATE orders SET stock_deducted=FALSE WHERE status='cancelled'")
    cur.execute(
        """UPDATE products p SET stock = p.stock + pending.quantity
           FROM (
               SELECT oi.product_id, SUM(oi.quantity)::INTEGER AS quantity
               FROM orders o
               JOIN order_items oi ON oi.order_id = o.id
               WHERE o.status = 'pending' AND o.stock_deducted = TRUE
               GROUP BY oi.product_id
           ) pending
           WHERE p.id = pending.product_id"""
    )
    cur.execute(
        "UPDATE orders SET stock_deducted=FALSE WHERE status='pending' AND stock_deducted=TRUE"
    )
    cur.execute("SELECT COUNT(*) AS count FROM delivery_areas")
    if cur.fetchone()["count"] == 0:
        settings = get_settings(cur)
        cur.executemany(
            "INSERT INTO delivery_areas (name, fee) VALUES (%s, %s)",
            [
                ("Inside Dhaka", settings.get("delivery_dhaka", 60)),
                ("Outside Dhaka", settings.get("delivery_outside", 120)),
            ],
        )
    cur.execute(
        """UPDATE orders SET area_name = CASE area
               WHEN 'dhaka' THEN 'Inside Dhaka'
               WHEN 'outside' THEN 'Outside Dhaka'
               ELSE area
           END
           WHERE area_name IS NULL"""
    )
    cur.execute("SELECT id FROM admins WHERE username=%s", (ADMIN_USERNAME,))
    if not cur.fetchone():
        hashed = bcrypt.hashpw(ADMIN_PASSWORD.encode(), bcrypt.gensalt()).decode()
        cur.execute(
            "INSERT INTO admins (username, password_hash) VALUES (%s,%s)",
            (ADMIN_USERNAME, hashed),
        )
    conn.commit()
    conn.close()


def get_settings(cur):
    cur.execute("SELECT key, value FROM settings")
    return {r["key"]: float(r["value"]) for r in cur.fetchall()}


def current_admin(token: str = Depends(oauth2)):
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        username = payload["sub"]
    except (JWTError, KeyError):
        raise HTTPException(status_code=401, detail="Invalid token")
    conn = get_conn()
    cur = conn.cursor()
    try:
        cur.execute("SELECT username FROM admins WHERE username=%s", (username,))
        admin = cur.fetchone()
    finally:
        conn.close()
    if not admin:
        raise HTTPException(status_code=401, detail="Invalid admin account")
    return admin["username"]


# ---------- Public API ----------

@app.get("/api/products")
def list_products():
    conn = get_conn()
    cur = conn.cursor()
    cur.execute("SELECT * FROM products WHERE is_active=TRUE ORDER BY id")
    rows = cur.fetchall()
    conn.close()
    return rows


@app.get("/api/delivery-charges")
def delivery_charges():
    conn = get_conn()
    cur = conn.cursor()
    s = get_settings(cur)
    conn.close()
    return {"dhaka": s["delivery_dhaka"], "outside": s["delivery_outside"]}


@app.get("/api/delivery-areas")
def delivery_areas():
    conn = get_conn()
    cur = conn.cursor()
    cur.execute(
        "SELECT id, name, fee FROM delivery_areas WHERE is_active=TRUE ORDER BY id"
    )
    areas = cur.fetchall()
    conn.close()
    return areas


def send_new_order_notifications(order_id: int, total: float):
    conn = get_conn()
    cur = conn.cursor()
    try:
        cur.execute("SELECT endpoint, subscription FROM push_subscriptions")
        subscriptions = cur.fetchall()
    finally:
        conn.close()

    if not subscriptions:
        return
    if not all((VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT)):
        logger.warning("Push notifications are not configured; order %s was not sent", order_id)
        return

    payload = json.dumps({
        "title": "New order received",
        "body": f"Order #{order_id} · ৳{total:,.2f}",
        "url": "/admin",
    })
    for subscription in subscriptions:
        try:
            webpush(
                subscription_info=subscription["subscription"],
                data=payload,
                vapid_private_key=VAPID_PRIVATE_KEY,
                vapid_claims={"sub": VAPID_SUBJECT},
            )
        except WebPushException as exc:
            status_code = getattr(exc.response, "status_code", None)
            if status_code in (404, 410):
                conn = get_conn()
                cur = conn.cursor()
                try:
                    cur.execute(
                        "DELETE FROM push_subscriptions WHERE endpoint=%s",
                        (subscription["endpoint"],),
                    )
                    conn.commit()
                finally:
                    conn.close()
            else:
                logger.warning(
                    "Push delivery failed for order %s (HTTP %s)",
                    order_id,
                    status_code,
                    exc_info=True,
                )
        except Exception:
            logger.exception("Push delivery failed for order %s", order_id)


class Item(BaseModel):
    product_id: int
    quantity: int = Field(ge=1, le=100)


class OrderIn(BaseModel):
    customer_name: str = Field(min_length=2, max_length=150)
    phone: str = Field(min_length=11, max_length=14)
    address: str = Field(min_length=5)
    area: str  # "dhaka" or "outside"
    note: Optional[str] = None
    items: List[Item] = Field(min_length=1)


@app.post("/api/orders")
def create_order(order: OrderIn, background_tasks: BackgroundTasks):
    try:
        area_id = int(order.area)
    except ValueError:
        raise HTTPException(400, "Invalid delivery area")
    conn = get_conn()
    cur = conn.cursor()
    try:
        cur.execute(
            "SELECT name, fee FROM delivery_areas WHERE id=%s AND is_active=TRUE",
            (area_id,),
        )
        area = cur.fetchone()
        if not area:
            raise HTTPException(400, "Selected delivery area is unavailable")
        delivery = float(area["fee"])
        subtotal = 0
        lines = []
        for it in order.items:
            cur.execute(
                """SELECT id, name, price FROM products
                   WHERE id=%s AND is_active=TRUE""",
                (it.product_id,),
            )
            p = cur.fetchone()
            if not p:
                raise HTTPException(400, f"Product {it.product_id} not found")
            subtotal += float(p["price"]) * it.quantity
            lines.append((p, it.quantity))
        total = subtotal + delivery
        cur.execute(
            """INSERT INTO orders (customer_name, phone, address, area, area_name,
               note, subtotal, delivery_charge, total)
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING id""",
            (order.customer_name, order.phone, order.address, str(area_id),
             area["name"], order.note, subtotal, delivery, total),
        )
        order_id = cur.fetchone()["id"]
        for p, qty in lines:
            cur.execute(
                """INSERT INTO order_items (order_id, product_id, product_name, price, quantity)
                   VALUES (%s,%s,%s,%s,%s)""",
                (order_id, p["id"], p["name"], p["price"], qty),
            )
        conn.commit()
        background_tasks.add_task(send_new_order_notifications, order_id, total)
        return {"order_id": order_id, "subtotal": subtotal,
                "delivery_charge": delivery, "total": total}

    except Exception:
        conn.rollback()
        raise

    finally:
        conn.close()


# ---------- Admin API ----------

@app.post("/api/admin/login")
def login(form: OAuth2PasswordRequestForm = Depends()):
    conn = get_conn()
    cur = conn.cursor()
    cur.execute("SELECT * FROM admins WHERE username=%s", (form.username,))
    admin = cur.fetchone()
    conn.close()
    if not admin or not bcrypt.checkpw(form.password.encode(), admin["password_hash"].encode()):
        raise HTTPException(status_code=401, detail="Wrong username or password")
    token = jwt.encode(
        {"sub": admin["username"], "exp": datetime.now(timezone.utc) + timedelta(hours=12)},
        SECRET_KEY, algorithm=ALGORITHM,
    )
    return {"access_token": token, "token_type": "bearer"}


@app.get("/api/admin/orders")
def admin_orders(status: Optional[str] = None, admin: str = Depends(current_admin)):
    conn = get_conn()
    cur = conn.cursor()
    if status:
        cur.execute("SELECT * FROM orders WHERE status=%s ORDER BY id DESC", (status,))
    else:
        cur.execute("SELECT * FROM orders ORDER BY id DESC")
    orders = cur.fetchall()
    for o in orders:
        cur.execute("SELECT * FROM order_items WHERE order_id=%s", (o["id"],))
        o["items"] = cur.fetchall()
    conn.close()
    return orders


@app.get("/api/admin/push/config")
def admin_push_config(admin: str = Depends(current_admin)):
    configured = all((VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT))
    return {
        "enabled": configured,
        "public_key": VAPID_PUBLIC_KEY if configured else None,
    }


class PushSubscriptionIn(BaseModel):
    endpoint: str = Field(min_length=1, max_length=2048)
    keys: Dict[str, str]

    @field_validator("endpoint")
    @classmethod
    def validate_endpoint(cls, value: str) -> str:
        parsed = urlparse(value)
        if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
            raise ValueError("Push subscription endpoint must be a valid HTTPS URL")
        return value

    @field_validator("keys")
    @classmethod
    def validate_keys(cls, value: Dict[str, str]) -> Dict[str, str]:
        if not value.get("p256dh") or not value.get("auth"):
            raise ValueError("Push subscription must include p256dh and auth keys")
        return value


def require_push_configuration():
    if not all((VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT)):
        raise HTTPException(
            503,
            "Push notifications are not configured. Set VAPID_PUBLIC_KEY, "
            "VAPID_PRIVATE_KEY, and VAPID_SUBJECT on the backend.",
        )


@app.post("/api/admin/push/subscriptions")
def save_push_subscription(
    subscription: PushSubscriptionIn,
    admin: str = Depends(current_admin),
):
    require_push_configuration()
    conn = get_conn()
    cur = conn.cursor()
    try:
        cur.execute(
            """INSERT INTO push_subscriptions (endpoint, subscription, admin_username)
               VALUES (%s, %s, %s)
               ON CONFLICT (endpoint) DO UPDATE
               SET subscription=EXCLUDED.subscription,
                   admin_username=EXCLUDED.admin_username""",
            (subscription.endpoint, Json(subscription.model_dump()), admin),
        )
        conn.commit()
        return {"ok": True}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


class PushSubscriptionDeleteIn(BaseModel):
    endpoint: str = Field(min_length=1, max_length=2048)


@app.delete("/api/admin/push/subscriptions")
def delete_push_subscription(
    subscription: PushSubscriptionDeleteIn,
    admin: str = Depends(current_admin),
):
    conn = get_conn()
    cur = conn.cursor()
    try:
        cur.execute(
            "DELETE FROM push_subscriptions WHERE endpoint=%s AND admin_username=%s",
            (subscription.endpoint, admin),
        )
        conn.commit()
        return {"ok": True}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


@app.get("/api/admin/delivery-charges")
def admin_delivery_charges(admin: str = Depends(current_admin)):
    conn = get_conn()
    cur = conn.cursor()
    settings = get_settings(cur)
    conn.close()
    return {
        "dhaka": settings["delivery_dhaka"],
        "outside": settings["delivery_outside"],
    }


@app.get("/api/admin/delivery-areas")
def admin_delivery_areas(admin: str = Depends(current_admin)):
    conn = get_conn()
    cur = conn.cursor()
    cur.execute("SELECT id, name, fee, is_active FROM delivery_areas ORDER BY id")
    areas = cur.fetchall()
    conn.close()
    return areas


class DeliveryAreaIn(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    fee: float = Field(ge=0)


@app.post("/api/admin/delivery-areas")
def add_delivery_area(area: DeliveryAreaIn, admin: str = Depends(current_admin)):
    name = area.name.strip()
    if len(name) < 2:
        raise HTTPException(422, "Area name must contain at least 2 non-space characters")
    conn = get_conn()
    cur = conn.cursor()
    try:
        cur.execute(
            """INSERT INTO delivery_areas (name, fee) VALUES (%s, %s)
               RETURNING id, name, fee, is_active""",
            (name, area.fee),
        )
        result = cur.fetchone()
        conn.commit()
        return result
    except psycopg2.errors.UniqueViolation:
        conn.rollback()
        raise HTTPException(409, "A delivery area with this name already exists")
    finally:
        conn.close()


@app.put("/api/admin/delivery-areas/{area_id}")
def update_delivery_area(
    area_id: int,
    area: DeliveryAreaIn,
    admin: str = Depends(current_admin),
):
    name = area.name.strip()
    if len(name) < 2:
        raise HTTPException(422, "Area name must contain at least 2 non-space characters")
    conn = get_conn()
    cur = conn.cursor()
    try:
        cur.execute(
            """UPDATE delivery_areas SET name=%s, fee=%s
               WHERE id=%s RETURNING id, name, fee, is_active""",
            (name, area.fee, area_id),
        )
        result = cur.fetchone()
        if not result:
            raise HTTPException(404, "Delivery area not found")
        conn.commit()
        return result
    except psycopg2.errors.UniqueViolation:
        conn.rollback()
        raise HTTPException(409, "A delivery area with this name already exists")
    finally:
        conn.close()


@app.patch("/api/admin/delivery-areas/{area_id}/active")
def set_delivery_area_active(
    area_id: int,
    active: bool,
    admin: str = Depends(current_admin),
):
    conn = get_conn()
    cur = conn.cursor()
    try:
        cur.execute("SELECT is_active FROM delivery_areas WHERE id=%s FOR UPDATE", (area_id,))
        area = cur.fetchone()
        if not area:
            raise HTTPException(404, "Delivery area not found")
        if area["is_active"] and not active:
            cur.execute("SELECT COUNT(*) AS count FROM delivery_areas WHERE is_active=TRUE")
            if cur.fetchone()["count"] <= 1:
                raise HTTPException(400, "At least one delivery area must remain active")
        cur.execute(
            "UPDATE delivery_areas SET is_active=%s WHERE id=%s RETURNING id, name, fee, is_active",
            (active, area_id),
        )
        result = cur.fetchone()
        conn.commit()
        return result
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


class DeliveryChargesIn(BaseModel):
    dhaka: float = Field(ge=0)
    outside: float = Field(ge=0)


@app.put("/api/admin/delivery-charges")
def update_delivery_charges(
    charges: DeliveryChargesIn,
    admin: str = Depends(current_admin),
):
    conn = get_conn()
    cur = conn.cursor()
    try:
        cur.executemany(
            """INSERT INTO settings (key, value) VALUES (%s, %s)
               ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value""",
            [
                ("delivery_dhaka", str(charges.dhaka)),
                ("delivery_outside", str(charges.outside)),
            ],
        )
        conn.commit()
        return {"dhaka": charges.dhaka, "outside": charges.outside}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


class StatusIn(BaseModel):
    status: str


@app.patch("/api/admin/orders/{order_id}")
def update_status(order_id: int, body: StatusIn, admin: str = Depends(current_admin)):
    if body.status not in ("pending", "confirmed", "shipped", "delivered", "cancelled"):
        raise HTTPException(400, "Invalid status")
    conn = get_conn()
    cur = conn.cursor()
    try:
        cur.execute(
            "SELECT status, stock_deducted FROM orders WHERE id=%s FOR UPDATE",
            (order_id,),
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(404, "Order not found")
        old = row["status"]
        new = body.status
        stock_deducted = row["stock_deducted"]

        if new == "confirmed" and not stock_deducted:
            cur.execute(
                """UPDATE products p SET stock = p.stock - oi.quantity
                   FROM order_items oi
                   WHERE oi.order_id=%s AND oi.product_id = p.id""",
                (order_id,),
            )
            stock_deducted = True
        elif new in ("pending", "cancelled") and stock_deducted:
            cur.execute(
                """UPDATE products p SET stock = p.stock + oi.quantity
                   FROM order_items oi
                   WHERE oi.order_id=%s AND oi.product_id = p.id""",
                (order_id,),
            )
            stock_deducted = False

        cur.execute(
            "UPDATE orders SET status=%s, stock_deducted=%s WHERE id=%s",
            (new, stock_deducted, order_id),
        )
        conn.commit()
        return {"ok": True}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


@app.post("/api/admin/products/upload")
async def upload_product_image(
    file: UploadFile = File(...),
    admin: str = Depends(current_admin),
):
    allowed = {"image/jpeg", "image/png", "image/webp", "image/gif"}
    if file.content_type not in allowed:
        raise HTTPException(400, "Only JPG, PNG, WEBP, or GIF images are allowed")
    content = await file.read()
    if len(content) > 5 * 1024 * 1024:
        raise HTTPException(400, "Image must be 5 MB or smaller")
    configure_cloudinary()
    try:
        result = cloudinary.uploader.upload(
            content,
            folder="order-website/products",
            public_id=uuid.uuid4().hex,
            resource_type="image",
        )
    except cloudinary.exceptions.Error as exc:
        raise HTTPException(502, "Cloudinary image upload failed.") from exc
    return {"url": result["secure_url"]}


@app.post("/api/admin/products/migrate-images")
def migrate_product_images(admin: str = Depends(current_admin)):
    configure_cloudinary()
    conn = get_conn()
    cur = conn.cursor()
    try:
        cur.execute(
            """SELECT id, image_url, image_urls FROM products
               WHERE image_url LIKE '/uploads/%'
                  OR image_urls::text LIKE '%/uploads/%'
               ORDER BY id"""
        )
        products = cur.fetchall()
        migrated = 0
        failures = []
        for product in products:
            images = product["image_urls"] or ([product["image_url"]] if product["image_url"] else [])
            cloudinary_images = []
            product_migrated = 0
            failed = False
            for image in images:
                image_path = urlparse(image).path
                if not image_path.startswith("/uploads/"):
                    cloudinary_images.append(image)
                    continue
                local_file = (UPLOAD_DIR / Path(image_path).name).resolve()
                if local_file.parent != UPLOAD_DIR.resolve() or not local_file.is_file():
                    failures.append({"product_id": product["id"], "reason": "Local image file not found"})
                    failed = True
                    break
                try:
                    result = cloudinary.uploader.upload(
                        str(local_file),
                        folder="order-website/products",
                        public_id=uuid.uuid4().hex,
                        resource_type="image",
                    )
                except cloudinary.exceptions.Error:
                    failures.append({"product_id": product["id"], "reason": "Cloudinary upload failed"})
                    failed = True
                    break
                cloudinary_images.append(result["secure_url"])
                product_migrated += 1
            if failed:
                continue
            cur.execute(
                "UPDATE products SET image_url=%s, image_urls=%s WHERE id=%s",
                (cloudinary_images[0] if cloudinary_images else None, Json(cloudinary_images), product["id"]),
            )
            migrated += product_migrated
        conn.commit()
        return {"migrated": migrated, "failed": failures}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


class ProductIn(BaseModel):
    name: str
    description: Optional[str] = None
    price: float
    category: str = Field(default="Other", min_length=1, max_length=100)
    image_url: Optional[str] = None
    image_urls: List[str] = Field(default_factory=list, max_length=4)
    stock: int = 100
    is_active: bool = True

    @field_validator("category")
    @classmethod
    def normalize_category(cls, value: str) -> str:
        category = value.strip()
        if not category:
            raise ValueError("Category cannot be empty")
        return category

    @field_validator("image_urls")
    @classmethod
    def clean_image_urls(cls, value: List[str]) -> List[str]:
        images = [url for url in dict.fromkeys(url.strip() for url in value) if url]
        if len(images) > 4:
            raise ValueError("A product can have up to 4 images")
        return images


def product_images(p: ProductIn) -> List[str]:
    images = p.image_urls or ([p.image_url] if p.image_url else [])
    return images[:4]


@app.get("/api/admin/products")
def admin_products(admin: str = Depends(current_admin)):
    conn = get_conn()
    cur = conn.cursor()
    cur.execute("SELECT * FROM products ORDER BY id")
    rows = cur.fetchall()
    conn.close()
    return rows


@app.post("/api/admin/products")
def add_product(p: ProductIn, admin: str = Depends(current_admin)):
    conn = get_conn()
    cur = conn.cursor()
    cur.execute(
        """INSERT INTO products
           (name, description, price, category, image_url, image_urls, stock, is_active)
           VALUES (%s,%s,%s,%s,%s,%s,%s,%s) RETURNING id""",
        (p.name, p.description, p.price, p.category, (product_images(p) or [None])[0],
         Json(product_images(p)), p.stock, p.is_active),
    )
    pid = cur.fetchone()["id"]
    conn.commit()
    conn.close()
    return {"id": pid}


@app.put("/api/admin/products/{pid}")
def edit_product(pid: int, p: ProductIn, admin: str = Depends(current_admin)):
    conn = get_conn()
    cur = conn.cursor()
    cur.execute(
        """UPDATE products SET name=%s, description=%s, price=%s, category=%s,
           image_url=%s, image_urls=%s, stock=%s, is_active=%s WHERE id=%s""",
        (p.name, p.description, p.price, p.category,
         (product_images(p) or [None])[0], Json(product_images(p)),
         p.stock, p.is_active, pid),
    )
    conn.commit()
    conn.close()
    return {"ok": True}


@app.delete("/api/admin/products/{pid}")
def delete_product(pid: int, admin: str = Depends(current_admin)):
    conn = get_conn()
    cur = conn.cursor()
    try:
        cur.execute("SELECT id FROM products WHERE id=%s FOR UPDATE", (pid,))
        if not cur.fetchone():
            raise HTTPException(404, "Product not found")
        # Keep historical order lines while removing their link to this product.
        cur.execute("UPDATE order_items SET product_id=NULL WHERE product_id=%s", (pid,))
        cur.execute("DELETE FROM products WHERE id=%s", (pid,))
        conn.commit()
        return {"ok": True}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
