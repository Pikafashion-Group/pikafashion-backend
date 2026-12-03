require("dotenv").config();

const app = require("./src/app");
const supabase = require("./src/config/supabase");

const PORT = process.env.PORT || 4000;
const CATALOG_BUCKET = process.env.SUPABASE_CATALOG_BUCKET || "product-catalogs";

app.listen(PORT, () => {
  console.log(`Servidor PikaFashion ejecutándose en http://localhost:${PORT}`);
  void checkCatalogResources();
});

async function checkCatalogResources() {
  const [tableCheck, bucketCheck] = await Promise.all([
    supabase.from("product_catalogs").select("id").limit(1),
    supabase.storage.getBucket(CATALOG_BUCKET),
  ]);

  if (tableCheck.error) {
    console.warn("Aviso de configuración: no se pudo verificar public.product_catalogs. Revisa que la tabla exista y que las políticas de Supabase permitan consultarla.");
  } else {
    console.log("Configuración verificada: tabla product_catalogs disponible.");
  }

  if (bucketCheck.error) {
    console.warn(`Aviso de configuración: no se pudo verificar el bucket ${CATALOG_BUCKET}. Créalo en Supabase Storage y revisa sus permisos y el límite de 50 MB.`);
  } else {
    const sizeLimit = Number(bucketCheck.data?.file_size_limit);
    const sizeDiagnostic = Number.isFinite(sizeLimit) && sizeLimit > 0
      ? ` Límite configurado: ${(sizeLimit / (1024 * 1024)).toFixed(0)} MB.`
      : " Revisa en Supabase Storage que el límite sea de al menos 50 MB.";
    console.log(`Configuración verificada: bucket ${CATALOG_BUCKET} disponible.${sizeDiagnostic}`);
  }
}
