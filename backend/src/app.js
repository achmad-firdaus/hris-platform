const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const pinoHttp = require("pino-http");
const cookieParser = require("cookie-parser");

const { pool } = require("./config/db");
const { router: apiRouter } = require("./routes/index");
const { router: healthRouter } = require("./routes/healthRoutes");
const logger = require("./utils/logger");
const { uuidV4 } = require("./utils/uuidV4");
const { errorHandler } = require("./middlewares/errorHandler");

const app = express();

// CORS first so preflight and cross-origin headers are allowed before any other middleware.
app.use(
  cors({
    origin: true,
    credentials: true,
    allowedHeaders: ["Content-Type", "Authorization", "x-request-id"],
  })
);

// Security headers (response only)
app.use(helmet());

// Request body parsing
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

// Structured request logging
app.use(
  pinoHttp({
    logger,
    genReqId: (req) => req.header("x-request-id") || uuidV4(),
    customAttributeKeys: { reqId: "request_id" },
    customProps: function () {
      return {};
    },
    customLogLevel: function (_req, res, err) {
      if (err || res.statusCode >= 500) return "error";
      if (res.statusCode >= 400) return "warn";
      return "info";
    },
  })
);

// Health endpoints are always public.
app.use(healthRouter);

app.use("/api", apiRouter);

// Basic 404
app.use((_req, res) => {
  res.status(404).json({
    success: false,
    message: "Not found",
    error_code: "NOT_FOUND",
    details: {},
  });
});

// Central error handler must be last.
app.use(errorHandler);

module.exports = { app, pool };

