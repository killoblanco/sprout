import { Button, Logo } from "@kevolution/sprout/ui";
import type { View } from "@kevolution/sprout/views";
import type { Context } from "hono";
import type { Child } from "hono/jsx";

/** La cabecera y el pie de todas las páginas públicas. */
export const pagina = (view: View, c: Context, contenido: Child) => (
  <div class="mx-auto flex min-h-dvh max-w-3xl flex-col px-4 md:px-8">
    <a
      href="#contenido"
      class="sr-only rounded-md bg-background px-3 py-2 focus:not-sr-only focus:absolute focus:top-2 focus:outline-2 focus:outline-ring"
    >
      Saltar al contenido
    </a>
    <header class="flex flex-wrap items-center justify-between gap-4 border-b border-border py-4">
      <a href="/" class="flex items-center gap-2 rounded-sm font-semibold underline-offset-4 hover:underline" translate="no">
        <Logo />
        Sprout
      </a>
      <nav aria-label="Principal" class="flex items-center gap-1">
        <Button href="/blog" variant="ghost" size="sm" aria-current={c.req.path.startsWith("/blog") ? "page" : undefined}>
          Blog
        </Button>
        {view.can("admin.access") && (
          <Button href="/admin" variant="ghost" size="sm">
            Administración
          </Button>
        )}
      </nav>
    </header>
    <main id="contenido" tabindex={-1} class="grid flex-1 grid-cols-1 content-start gap-8 py-8 outline-none">
      {contenido}
    </main>
    <footer class="flex flex-wrap items-center justify-between gap-4 border-t border-border py-6 text-sm text-muted-foreground">
      <a href="/blog/feed.xml" class="rounded-sm underline underline-offset-4">
        RSS
      </a>
      {view.user ? (
        <form method="post" action="/logout">
          <Button type="submit" variant="outline" size="sm">
            Cerrar sesión
          </Button>
        </form>
      ) : (
        <Button href="/login" variant="outline" size="sm">
          Iniciar sesión
        </Button>
      )}
    </footer>
  </div>
);
