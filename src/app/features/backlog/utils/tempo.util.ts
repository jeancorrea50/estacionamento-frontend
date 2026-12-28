/** Horas → "menos de 1 h", "5 h" ou "3 d". */
export function duracao(horas: number): string {
  if (horas < 1) return 'menos de 1 h';
  return horas < 48 ? `${Math.round(horas)} h` : `${Math.floor(horas / 24)} d`;
}
