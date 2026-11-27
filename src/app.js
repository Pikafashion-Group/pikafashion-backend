
const express = require("express");
const cors = require("cors");

const app = express();

// Middlewares
app.use(cors());
app.use(express.json());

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

module.exports = app;
