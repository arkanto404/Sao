# Despliegue personal y seguro (Meridian SMC)

## 1. Variables de entorno requeridas en el hosting
Configurá estas variables en Cloud Run (o en tu archivo `.env` local; **nunca** con prefijo `VITE_`):

- `GEMINI_API_KEY` — clave de Gemini API (análisis SMC, vigía BTC y auditoría de backtest).
- `ACCESS_PASSCODE` — clave personal obligatoria (mínimo 8 caracteres) para desbloquear el terminal y autorizar `/api/*`.
- `SERVICE_PAUSED` — `false` en uso normal, `true` para cortar al instante las rutas de mercado, IA, Deriv y Discord manteniendo `/health`.
- `DISCORD_WEBHOOK_URL` — opcional, URL oficial HTTPS (`https://discord.com/api/webhooks/...`).
- `DERIV_APP_ID` — opcional, ID numérico de Deriv WebSocket (por defecto `1089`).
- `DERIV_API_TOKEN` — opcional, token de solo lectura de Deriv WebSocket.
- `PORT` — Cloud Run lo asigna automáticamente (local usa `3000`).

> En Cloud Run, usá **Secret Manager** para `GEMINI_API_KEY`, `ACCESS_PASSCODE`, `DISCORD_WEBHOOK_URL` y `DERIV_API_TOKEN`.

## 2. Despliegue en Google Cloud Run (restringido)
```bash
gcloud run deploy meridian-smc \
  --source . \
  --region us-central1 \
  --no-allow-unauthenticated \
  --min-instances 0 \
  --max-instances 1 \
  --memory 512Mi \
  --set-env-vars "NODE_ENV=production,SERVICE_PAUSED=false,DERIV_APP_ID=1089"
```

- `--no-allow-unauthenticated`: bloquea el acceso público en la capa IAM de Google Cloud (además de la clave `ACCESS_PASSCODE` dentro de la app).
- Para entrar desde tu navegador con IAM activo podés usar el proxy local temporal:
  `gcloud run services proxy meridian-smc --region us-central1 --port 8080`
- Si preferís abrir la URL HTTPS directa (solo protegida por `ACCESS_PASSCODE` + rate-limit), omití `--no-allow-unauthenticated` y asegurá una clave `ACCESS_PASSCODE` larga y única.

## 3. Cómo probarlo en local
### Con Bun o Node (modo desarrollo)
```bash
cp .env.example .env
# Editá .env y cargá ACCESS_PASSCODE (y GEMINI_API_KEY si querés IA)
npm run dev   # o: bun run dev
```
Abrí `http://localhost:3000`. Verificá el estado rápido:
```bash
curl http://localhost:3000/health
```

### Con Docker (igual que producción)
```bash
docker build -t meridian-smc .
docker run --rm -p 8080:8080 --env-file .env meridian-smc
```
Abrí `http://localhost:8080` y verificá `curl http://localhost:8080/health`.

## 4. Cómo apagarlo o cortar el acceso cuando no lo uses
1. **Pausa instantánea (sin borrar el servicio):** cambiá `SERVICE_PAUSED=true` en Cloud Run o en `.env`. Todas las rutas `/api/*` responden `503` y no salen llamadas a Gemini, Binance, Deriv ni Discord.
2. **Costo cero en reposo:** con `--min-instances 0`, Cloud Run apaga el contenedor automáticamente tras unos minutos sin tráfico.
3. **Cerrar sesión activa:** usá el botón **candado** en la barra superior (revoca el token en memoria del servidor).
4. **Corte total:** `gcloud run services update meridian-smc --region us-central1 --no-traffic` o eliminá el servicio con `gcloud run services delete meridian-smc --region us-central1`.
5. **Rotación:** cambiá `ACCESS_PASSCODE` o revocá el webhook/clave en Gemini y Discord.
