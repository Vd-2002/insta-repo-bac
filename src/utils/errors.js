class AppError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = true;
  }
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      message: err.message,
    });
  }

  if (err && err.name === 'ZodError') {
    const firstIssue = err.issues?.[0];
    return res.status(400).json({
      success: false,
      message: firstIssue ? `${firstIssue.path.join('.') || 'field'}: ${firstIssue.message}` : 'Validation failed',
    });
  }

  if (err && err.code === 'P2002') {
    return res.status(409).json({
      success: false,
      message: 'A record with this unique value already exists',
    });
  }

  if (err && err.code === 'P2025') {
    return res.status(404).json({
      success: false,
      message: 'Requested record not found',
    });
  }

  if (process.env.NODE_ENV !== 'production') {
    console.error('Unhandled error:', err);
  }

  return res.status(500).json({
    success: false,
    message: 'Internal server error',
  });
}

module.exports = { AppError, errorHandler };

