/** Ignora linhas sem texto citável e o ID da alternativa que o contrato A10 inclui na entrega. */
export function writtenDefenseLines(text: string, selectedOptionId?: string | null) {
  return text.split(/\r?\n/).map(line => line.trim())
    .filter(line => line.length >= 4 && line !== selectedOptionId)
    .slice(0, 3).map(line => line.slice(0, 240));
}
