// Metro turns an image import into an asset reference that <Image source> accepts.
declare module '*.png' {
  const source: number;
  export default source;
}
