require('dotenv').config();
const { createApp } = require('./createApp');

const PORT = process.env.PORT || 5000;
const { server, connectDatabase } = createApp();

connectDatabase().finally(() => {
  server.listen(PORT, () => {
    console.log(`🎵 MusicTogether server listening on http://localhost:${PORT}`);
  });
});
