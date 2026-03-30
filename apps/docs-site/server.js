import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 3003);

app.use(express.static(path.join(__dirname, 'public')));
app.listen(port, () => console.log(`docs-site on http://localhost:${port}`));
