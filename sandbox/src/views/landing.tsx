import { View } from "@kevolution/sprout/views";

export class LandingPage extends View {
  render() {
    return (
      <>
        <h1>Hello, Sprout!</h1>
        <p>
          {this.user ? `Hola, ${this.user.name}` : "Nadie ha iniciado sesión"} · <a href="/facturas">Facturas</a>
          {this.user?.superuser && <a href="/admin"> · Administración</a>}
        </p>
      </>
    );
  }
}
