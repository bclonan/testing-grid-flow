import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 3001);

app.use(express.static(path.join(__dirname, 'public')));
app.listen(port, () => console.log(`customer-web on http://localhost:${port}`));
