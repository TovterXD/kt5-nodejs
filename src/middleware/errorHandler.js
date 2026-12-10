module.exports = (err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err.code === 'P2025') return res.status(404).json({ error: 'Not found' });
  if (err.code === 'P2002') return res.status(409).json({ error: 'Unique value already exists' });
  if (err.code === 'P2003') return res.status(409).json({ error: 'Related record constraint' });
  if (err.status === 413) return res.status(413).json({ error: 'Request body exceeds 10 KB' });
  if (err.status === 400) return res.status(400).json({ error: 'Invalid JSON' });
  if (err.status === 415) return res.status(415).json({ error: 'Unsupported request encoding' });

  const response = { error: 'Internal server error' };
  if (req.app.get('env') === 'development') response.stack = err.stack;
  return res.status(500).json(response);
};
