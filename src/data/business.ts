/**
 * Business registration details for Guido's sole proprietorship (eenmanszaak),
 * shown in the footer, on /contact and on /retainer. Only the VAT ID goes
 * here, never the omzetbelastingnummer (that one contains the BSN).
 */
export const business = {
  name: "Guido X Jansen",
  legalForm: "Sole proprietorship (eenmanszaak), the Netherlands",
  kvk: "42199213",
  vatId: "NL005580685B23",
} as const;
