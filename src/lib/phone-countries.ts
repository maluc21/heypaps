import type { AppLocale } from "@/i18n/config";
import { intlLocale } from "@/i18n/format";

export const COUNTRIES_BY_REGION = {
  América: [
    { name: "Antigua y Barbuda", dialCode: "+1268" },
    { name: "Argentina", dialCode: "+54" },
    { name: "Bahamas", dialCode: "+1242" },
    { name: "Barbados", dialCode: "+1246" },
    { name: "Belice", dialCode: "+501" },
    { name: "Bolivia", dialCode: "+591" },
    { name: "Brasil", dialCode: "+55" },
    { name: "Canadá", dialCode: "+1" },
    { name: "Chile", dialCode: "+56" },
    { name: "Colombia", dialCode: "+57" },
    { name: "Costa Rica", dialCode: "+506" },
    { name: "Cuba", dialCode: "+53" },
    { name: "Dominica", dialCode: "+1767" },
    { name: "Ecuador", dialCode: "+593" },
    { name: "El Salvador", dialCode: "+503" },
    { name: "Estados Unidos", dialCode: "+1" },
    { name: "Granada", dialCode: "+1473" },
    { name: "Guatemala", dialCode: "+502" },
    { name: "Guyana", dialCode: "+592" },
    { name: "Haití", dialCode: "+509" },
    { name: "Honduras", dialCode: "+504" },
    { name: "Jamaica", dialCode: "+1876" },
    { name: "México", dialCode: "+52" },
    { name: "Nicaragua", dialCode: "+505" },
    { name: "Panamá", dialCode: "+507" },
    { name: "Paraguay", dialCode: "+595" },
    { name: "Perú", dialCode: "+51" },
    { name: "República Dominicana", dialCode: "+1809" },
    { name: "San Cristóbal y Nieves", dialCode: "+1869" },
    { name: "San Vicente y las Granadinas", dialCode: "+1784" },
    { name: "Santa Lucía", dialCode: "+1758" },
    { name: "Surinam", dialCode: "+597" },
    { name: "Trinidad y Tobago", dialCode: "+1868" },
    { name: "Uruguay", dialCode: "+598" },
    { name: "Venezuela", dialCode: "+58" },
  ],
  Europa: [
    { name: "Albania", dialCode: "+355" },
    { name: "Alemania", dialCode: "+49" },
    { name: "Andorra", dialCode: "+376" },
    { name: "Armenia", dialCode: "+374" },
    { name: "Austria", dialCode: "+43" },
    { name: "Azerbaiyán", dialCode: "+994" },
    { name: "Bélgica", dialCode: "+32" },
    { name: "Bielorrusia", dialCode: "+375" },
    { name: "Bosnia y Herzegovina", dialCode: "+387" },
    { name: "Bulgaria", dialCode: "+359" },
    { name: "Chipre", dialCode: "+357" },
    { name: "Ciudad del Vaticano", dialCode: "+39" },
    { name: "Croacia", dialCode: "+385" },
    { name: "Dinamarca", dialCode: "+45" },
    { name: "Eslovaquia", dialCode: "+421" },
    { name: "Eslovenia", dialCode: "+386" },
    { name: "España", dialCode: "+34" },
    { name: "Estonia", dialCode: "+372" },
    { name: "Finlandia", dialCode: "+358" },
    { name: "Francia", dialCode: "+33" },
    { name: "Georgia", dialCode: "+995" },
    { name: "Grecia", dialCode: "+30" },
    { name: "Hungría", dialCode: "+36" },
    { name: "Irlanda", dialCode: "+353" },
    { name: "Islandia", dialCode: "+354" },
    { name: "Italia", dialCode: "+39" },
    { name: "Kosovo", dialCode: "+383" },
    { name: "Letonia", dialCode: "+371" },
    { name: "Liechtenstein", dialCode: "+423" },
    { name: "Lituania", dialCode: "+370" },
    { name: "Luxemburgo", dialCode: "+352" },
    { name: "Macedonia del Norte", dialCode: "+389" },
    { name: "Malta", dialCode: "+356" },
    { name: "Moldavia", dialCode: "+373" },
    { name: "Mónaco", dialCode: "+377" },
    { name: "Montenegro", dialCode: "+382" },
    { name: "Noruega", dialCode: "+47" },
    { name: "Países Bajos", dialCode: "+31" },
    { name: "Polonia", dialCode: "+48" },
    { name: "Portugal", dialCode: "+351" },
    { name: "Reino Unido", dialCode: "+44" },
    { name: "República Checa", dialCode: "+420" },
    { name: "Rumanía", dialCode: "+40" },
    { name: "Rusia", dialCode: "+7" },
    { name: "San Marino", dialCode: "+378" },
    { name: "Serbia", dialCode: "+381" },
    { name: "Suecia", dialCode: "+46" },
    { name: "Suiza", dialCode: "+41" },
    { name: "Turquía", dialCode: "+90" },
    { name: "Ucrania", dialCode: "+380" },
  ],
} as const;

const PHONE_COUNTRIES_LIST = Object.values(COUNTRIES_BY_REGION).flat();

export const PHONE_COUNTRIES = PHONE_COUNTRIES_LIST;
export const PHONE_COUNTRIES_BY_LONGEST_CODE = [...PHONE_COUNTRIES_LIST].sort(
  (a, b) => b.dialCode.length - a.dialCode.length,
);

export function splitPhoneNumber(phone: string) {
  const digits = phone.replace(/\D/g, "");
  const country = PHONE_COUNTRIES_BY_LONGEST_CODE.find((item) =>
    digits.startsWith(item.dialCode.slice(1)),
  );

  return country
    ? {
        dialCode: country.dialCode,
        number: digits.slice(country.dialCode.length - 1),
        countryName: country.name,
      }
    : { dialCode: "+504", number: digits, countryName: "Honduras" };
}

let spanishRegionByCode: Map<string, string> | null = null;

export function localizeCountryName(name: string, locale: AppLocale): string {
  if (locale === "es") return name;
  try {
    if (!spanishRegionByCode) {
      spanishRegionByCode = new Map();
      const esNames = new Intl.DisplayNames(["es"], { type: "region" });
      for (let a = 65; a <= 90; a++) {
        for (let b = 65; b <= 90; b++) {
          const code = String.fromCharCode(a, b);
          const label = esNames.of(code);
          if (label && label !== code) spanishRegionByCode.set(label.toLowerCase(), code);
        }
      }
    }
    const code = spanishRegionByCode.get(name.toLowerCase());
    if (code) {
      const localized = new Intl.DisplayNames([intlLocale(locale)], {
        type: "region",
      }).of(code);
      if (localized) return localized;
    }
  } catch {
    // Fallback al nombre original.
  }
  return name;
}
