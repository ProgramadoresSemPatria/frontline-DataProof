'use client';

export function CredentialPrintButton() {
  return <button type="button" className="ghost credential-no-print" onClick={() => window.print()}>
    Imprimir ou salvar em PDF
  </button>;
}
