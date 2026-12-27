# OpenAI integration setup

AI shape generation runs through the server-only `POST /api/generate-shape` route. The browser never receives the OpenAI credential.

## Environment variables

For local development, create `.env.local` in the project root:

```env
OPENAI_API_KEY=sk-your-project-key
# Optional; defaults to gpt-6-luna
OPENAI_MODEL=
```

OpenAI shuts down `gpt-4.1-mini` and `gpt-4o-mini` on January 14, 2027. If `OPENAI_MODEL` is still set to either one, locally or in Vercel, it overrides the new default. Remove it. The image model, `OPENAI_IMAGE_MODEL`, defaults to `gpt-image-2.6-flare`. If the variable is still set to `gpt-image-2`, which shuts down on February 10, 2027, remove it.

OpenAI's documentation confirms that Flare accepts this route's request (image generation endpoint, `1024x1024`, `low` quality) and returns PNG data as `b64_json`. One live image on December 27, 2026 worked in 3.5 seconds and traced to a valid, recognizable cupcake outline, with a rough edge where the cherry stem was. OpenAI estimates $0.0247 per image, up from $0.0059 for `gpt-image-2` at the same settings, plus a small charge for the prompt. OpenAI may require organization verification before the first image. If the image call fails, the route falls back to the text model.

`OPENAI_MODEL` only changes that text fallback. The workspace assistant ignores it. In one live try each, `gpt-6-luna` and `gpt-5.4-mini` both needed a second attempt and returned outlines that passed the print checks but didn't look like the cupcake that was asked for.

For Vercel, add `OPENAI_API_KEY` under **Project Settings → Environment Variables** for Production, Preview, and Development. Add `OPENAI_MODEL` only when you want to override the default. Redeploy after changing the variables.

Never use `NEXT_PUBLIC_OPENAI_API_KEY`. Any variable prefixed with `NEXT_PUBLIC_` is included in browser JavaScript and must be considered public.

## Request flow

1. The browser sends a description to `/api/generate-shape`.
2. The route validates its size and applies a best-effort per-IP rate limit.
3. The server calls the OpenAI Responses API with a strict JSON schema.
4. The route validates and closes the returned outline before sending shape coordinates to the browser.
5. If the route fails, the browser uses the existing procedural fallback.

The route accepts descriptions from 3 to 200 characters and allows 10 requests per IP during a 10-minute window per warm server instance. For stronger distributed enforcement, configure a Vercel Firewall rate-limit rule or use a shared data store.

## Secret rotation

If a key was ever configured as `NEXT_PUBLIC_OPENAI_API_KEY`, revoke it in the OpenAI dashboard, remove that variable from Vercel, create a replacement key, and store the replacement only as `OPENAI_API_KEY`. After redeployment, search the public JavaScript bundles to confirm the revoked key is absent.

