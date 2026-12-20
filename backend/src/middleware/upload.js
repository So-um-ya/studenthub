'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');

// Allow-list by MIME type AND extension — either mismatching is rejected.
const IMAGE_TYPES = new Map([
  ['image/jpeg', ['.jpg', '.jpeg']],
  ['image/png', ['.png']],
  ['image/webp', ['.webp']],
  ['image/gif', ['.gif']],
]);

const DOC_TYPES = new Map([
  ['application/pdf', ['.pdf']],
  ['text/plain', ['.txt']],
  ['application/zip', ['.zip']],
  [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ['.docx'],
  ],
]);

fs.mkdirSync(env.uploads.dir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, env.uploads.dir),
  filename: (_req, file, cb) => {
    // Never trust the client filename — generate our own, keep only the ext.
    const ext = path.extname(file.originalname || '').toLowerCase().slice(0, 10);
    cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`);
  },
});

function fileFilter(allowed) {
  return (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const permittedExts = allowed.get(file.mimetype);
    if (!permittedExts || !permittedExts.includes(ext)) {
      return cb(ApiError.badRequest(`Unsupported file type: ${file.mimetype || ext || 'unknown'}`));
    }
    return cb(null, true);
  };
}

const imageUpload = multer({
  storage,
  limits: { fileSize: env.uploads.maxBytes, files: 6 },
  fileFilter: fileFilter(IMAGE_TYPES),
});

const attachmentUpload = multer({
  storage,
  limits: { fileSize: env.uploads.maxBytes, files: 4 },
  fileFilter: fileFilter(new Map([...IMAGE_TYPES, ...DOC_TYPES])),
});

/** Map a stored file into the public attachment shape. */
function toAttachment(file) {
  return {
    url: `/uploads/${file.filename}`,
    name: file.originalname,
    mimeType: file.mimetype,
    size: file.size,
  };
}

module.exports = {
  uploadAvatar: imageUpload.single('avatar'),
  uploadImages: imageUpload.array('images', 6),
  uploadAttachments: attachmentUpload.array('files', 4),
  toAttachment,
};
