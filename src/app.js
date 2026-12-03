
const express = require("express");
const cors = require("cors");
const supabase = require("./config/supabase");
const app = express();

// Middlewares
app.use(cors({
  origin: process.env.NODE_ENV === "production"
    ? true
    : ["http://localhost:5173", "http://127.0.0.1:5173"],
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type"],
}));
app.use(express.json());

const CATALOG_BUCKET = process.env.SUPABASE_CATALOG_BUCKET || "product-catalogs";
const MAX_CATALOG_SIZE = 50 * 1024 * 1024;
const catalogFields = "id,name,category,file_path,uploaded_at";

async function uploadCatalogPdf(filePath, body) {
  try {
    const { error } = await supabase.storage.from(CATALOG_BUCKET).upload(filePath, body, { contentType: "application/pdf", upsert: false });
    return error;
  } catch (error) {
    return error;
  }
}

function sendCatalogStorageError(res, error) {
  console.error(`Error al guardar el PDF en el bucket ${CATALOG_BUCKET}:`, error);
  const exceedsLimit = Number(error?.statusCode ?? error?.status) === 413 || /too large|payload.*large|exceed.*limit|maximum.*size/i.test(error?.message ?? "");
  if (exceedsLimit) {
    return res.status(413).json({ error: `El PDF supera el límite de 50 MB permitido para el bucket ${CATALOG_BUCKET}.` });
  }
  return res.status(502).json({ error: `No se pudo guardar el PDF en el bucket ${CATALOG_BUCKET}. Revisa la configuración de Supabase Storage.` });
}

app.get("/api/catalogs", async (_req, res) => {
  const { data, error } = await supabase.from("product_catalogs").select(catalogFields).order("uploaded_at", { ascending: false });
  if (error) return res.status(400).json({ error: error.message });
  res.json(data.map((item) => ({ id: item.id, name: item.name, category: item.category, filePath: item.file_path, uploadedAt: item.uploaded_at })));
});

app.post("/api/catalogs", express.raw({ type: "application/pdf", limit: MAX_CATALOG_SIZE }), async (req, res) => {
  const { name, category } = req.query;
  if (typeof name !== "string" || !name.trim() || name.length > 120 || typeof category !== "string" || !category.trim() || category.length > 80) return res.status(400).json({ error: "Indica un nombre y una categoría válidos." });
  if (!Buffer.isBuffer(req.body) || req.body.length < 5 || req.body.subarray(0, 5).toString() !== "%PDF-") return res.status(400).json({ error: "El archivo debe ser un PDF válido." });
  const id = require("crypto").randomUUID();
  const filePath = `${id}.pdf`;
  const uploadError = await uploadCatalogPdf(filePath, req.body);
  if (uploadError) return sendCatalogStorageError(res, uploadError);
  const { data, error } = await supabase.from("product_catalogs").insert({ id, name: name.trim(), category: category.trim(), file_path: filePath }).select(catalogFields).single();
  if (error) {
    await supabase.storage.from(CATALOG_BUCKET).remove([filePath]);
    console.error("Error al registrar el catálogo en public.product_catalogs:", error);
    return res.status(400).json({ error: `No se pudo guardar la información en product_catalogs: ${error.message}` });
  }
  res.status(201).json({ id: data.id, name: data.name, category: data.category, filePath: data.file_path, uploadedAt: data.uploaded_at });
});

app.put("/api/catalogs/:id", express.raw({ type: "application/pdf", limit: MAX_CATALOG_SIZE }), async (req, res) => {
  const { name, category } = req.query;
  if (typeof name !== "string" || !name.trim() || name.length > 120 || typeof category !== "string" || !category.trim() || category.length > 80) return res.status(400).json({ error: "Indica un nombre y una categoría válidos." });
  if (!Buffer.isBuffer(req.body) || req.body.length < 5 || req.body.subarray(0, 5).toString() !== "%PDF-") return res.status(400).json({ error: "El archivo debe ser un PDF válido." });
  const { data: current, error: findError } = await supabase.from("product_catalogs").select("file_path").eq("id", req.params.id).single();
  if (findError || !current) return res.status(404).json({ error: "No se encontró el catálogo." });
  const filePath = `${req.params.id}-${Date.now()}.pdf`;
  const uploadError = await uploadCatalogPdf(filePath, req.body);
  if (uploadError) return sendCatalogStorageError(res, uploadError);
  const { data, error } = await supabase.from("product_catalogs").update({ name: name.trim(), category: category.trim(), file_path: filePath, uploaded_at: new Date().toISOString() }).eq("id", req.params.id).select(catalogFields).single();
  if (error) {
    await supabase.storage.from(CATALOG_BUCKET).remove([filePath]);
    console.error("Error al actualizar el catálogo en public.product_catalogs:", error);
    return res.status(400).json({ error: `No se pudo actualizar la información en product_catalogs: ${error.message}` });
  }
  await supabase.storage.from(CATALOG_BUCKET).remove([current.file_path]);
  res.json({ id: data.id, name: data.name, category: data.category, filePath: data.file_path, uploadedAt: data.uploaded_at });
});

app.get("/api/catalogs/:id/open", async (req, res) => {
  const { data: item, error } = await supabase.from("product_catalogs").select("file_path").eq("id", req.params.id).single();
  if (error || !item) return res.status(404).json({ error: "No se encontró el catálogo." });
  const { data, error: signError } = await supabase.storage.from(CATALOG_BUCKET).createSignedUrl(item.file_path, 300);
  if (signError) return res.status(400).json({ error: signError.message });
  res.json({ url: data.signedUrl });
});

app.patch("/api/catalogs/:id/details", async (req, res) => {
  const { name, category } = req.body || {};
  if (typeof name !== "string" || !name.trim() || name.length > 120 || typeof category !== "string" || !category.trim() || category.length > 80) return res.status(400).json({ error: "Indica un nombre y una categoría válidos." });
  const { data, error } = await supabase.from("product_catalogs").update({ name: name.trim(), category: category.trim() }).eq("id", req.params.id).select(catalogFields).single();
  if (error) return res.status(400).json({ error: error.message });
  res.json({ id: data.id, name: data.name, category: data.category, filePath: data.file_path, uploadedAt: data.uploaded_at });
});

app.delete("/api/catalogs/:id", async (req, res) => {
  const { data: item, error } = await supabase.from("product_catalogs").select("file_path").eq("id", req.params.id).single();
  if (error || !item) return res.status(404).json({ error: "No se encontró el catálogo." });
  const { error: deleteError } = await supabase.from("product_catalogs").delete().eq("id", req.params.id);
  if (deleteError) return res.status(400).json({ error: deleteError.message });
  const { error: fileError } = await supabase.storage.from(CATALOG_BUCKET).remove([item.file_path]);
  if (fileError) return res.status(400).json({ error: fileError.message });
  res.status(204).end();
});

// Ruta principal para comprobar el servidor
app.get("/", (req, res) => {
  res.json({
    mensaje: "API de PikaGestión funcionando correctamente",
    estado: "Activo",
  });
});

// Ruta de comprobación de salud
app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    mensaje: "El servidor está funcionando",
  });
});

// Comprobar conexión real con Supabase
app.get("/api/supabase-check", async (req, res) => {
  try {
    const response = await fetch(
      `${process.env.SUPABASE_URL}/auth/v1/settings`,
      {
        headers: {
          apikey: process.env.SUPABASE_PUBLISHABLE_KEY,
      },
      }
    );

    if (!response.ok) {
  const errorDetails = await response.text();

  return res.status(response.status).json({
    success: false,
    message: "No se pudo conectar con Supabase",
    status: response.status,
    details: errorDetails,
  });
}

    res.json({
      success: true,
      message: "Conexión con Supabase establecida correctamente",
      status: response.status,
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error al conectar con Supabase",
      error: error.message,
    });
  }
});

app.use((err, _req, res, next) => {
  if (res.headersSent) return next(err);

  console.error("Error en la API:", err);
  const status = err.type === "entity.too.large" ? 413 : (err.status || 500);
  const message = status === 413
    ? "El PDF supera el tamaño máximo permitido (50 MB; revisa también el límite del bucket product-catalogs)."
    : status >= 500
      ? "Error interno del servidor."
      : (err.message || "No fue posible procesar la solicitud.");

  res.status(status).json({ error: message });
});

module.exports = app;


