// Accept the gateway ID, a GGUF-style ID or a label saved by an older LAT.
// Unknown user-installed models keep their own label.
function catalogName(value: string): string | undefined {
  const match = /^(hy-mt2|index-translate|(?:index-)?nativelong)[ -]+(?:(v[\d.]+)[ -]+)?(\d+(?:\.\d+)?b)(?:[ -]+(v[\d.]+))?[\s.:·(-]+(q\d+(?:_[a-z0-9]+)*|\d+(?:\.\d+)?-?bit)\)?$/i.exec(value.trim().replace(/\.gguf$/i, ""));
  if (!match) return;
  const [, rawFamily, leadingVersion, parameters, trailingVersion, rawQuantization] = match;
  const family = { "hy-mt2": "Hy-MT2", "index-translate": "Index-Translate" }[rawFamily.toLowerCase()] ?? "Index-NativeLong";
  const version = leadingVersion || trailingVersion;
  const quantization = rawQuantization.toLowerCase().endsWith("bit")
    ? rawQuantization.replace(/-?bit$/i, "-bit")
    : rawQuantization.toUpperCase();
  return [family, version?.toLowerCase(), parameters.toUpperCase(), "(" + quantization + ")"].filter(Boolean).join(" ");
}

export function modelDisplayName(id?: string | null, label?: string | null): string {
  return (id && catalogName(id)) || (label && catalogName(label)) || label || id || "";
}
