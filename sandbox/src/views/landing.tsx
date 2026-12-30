import { Button, Card, CardDescription, CardFooter, CardHeader, CardTitle } from "@kevolution/sprout/ui";
import { View } from "@kevolution/sprout/views";
import type { Context } from "hono";
import { pagina } from "./layout";

export class LandingPage extends View {
  render(c: Context) {
    return pagina(
      this,
      c,
      <Card class="max-w-lg">
        <CardHeader>
          <CardTitle as="h1">Hello, Sprout!</CardTitle>
          <CardDescription>{this.user ? `Hola, ${this.user.name}` : "Nadie ha iniciado sesión"}</CardDescription>
        </CardHeader>
        <CardFooter>
          <Button href="/facturas">Ver las facturas</Button>
        </CardFooter>
      </Card>,
    );
  }
}
