# Sinapse

## Ambiente local

Execute `npm ci` com Node.js 24 e use `npm run dev` para servir o painel em
`http://localhost:3001`. O backend local usa a porta 3000 por padrão. Se necessário,
configure `NEXT_PUBLIC_API_URL` em `.env.local`.

Em produção, configure `NEXT_PUBLIC_API_URL` com a URL HTTPS da API antes do build e
inclua a origem HTTPS do painel em `CORS_ALLOWED_ORIGINS` no backend. As operações
de login, renovação e logout passam pelo Next.js para que o cookie HttpOnly fique na
origem do painel. A implantação exige a versão compatível do backend, com a migração
de sessões aplicada.

This is a Next.js template with shadcn/ui.

## Adding components

To add components to your app, run the following command:

```bash
npx --no shadcn add button
```

This will place the ui components in the `components` directory.

## Using components

To use the components in your app, import them as follows:

```tsx
import { Button } from "@/components/ui/button";
```
