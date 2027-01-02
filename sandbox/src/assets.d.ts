/** The URL of a stylesheet that Vite compiles. */
declare module "*.css?url" {
  const url: string;
  export default url;
}
