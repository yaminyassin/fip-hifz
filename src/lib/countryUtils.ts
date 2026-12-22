export const AVAILABLE_COUNTRIES = [
    { name: "Albania", flag: "🇦🇱" },
    { name: "Algeria", flag: "🇩🇿" },
    { name: "Angola", flag: "🇦🇴" },
    { name: "Armenia", flag: "🇦🇲" },
    { name: "Australia", flag: "🇦🇺" },
    { name: "Azerbaijan", flag: "🇦🇿" },
    { name: "Bangladesh", flag: "🇧🇩" },
    { name: "Belgium", flag: "🇧🇪" },
    { name: "Bosnia and Herzegovina", flag: "🇧🇦" },
    { name: "Botswana", flag: "🇧🇼" },
    { name: "Brazil", flag: "🇧🇷" },
    { name: "Cape Verde", flag: "🇨🇻" },
    { name: "Croatia", flag: "🇭🇷" },
    { name: "Czech Republic", flag: "🇨🇿" },
    { name: "Denmark", flag: "🇩🇰" },
    { name: "Egypt", flag: "🇪🇬" },
    { name: "Ethiopia", flag: "🇪🇹" },
    { name: "Finland", flag: "🇫🇮" },
    { name: "France", flag: "🇫🇷" },
    { name: "Germany", flag: "🇩🇪" },
    { name: "Ghana", flag: "🇬🇭" },
    { name: "Greece", flag: "🇬🇷" },
    { name: "Guinea-Bissau", flag: "🇬🇼" },
    { name: "Guinea", flag: "🇬🇳" },
    { name: "Equatorial Guinea", flag: "🇬🇶" },
    { name: "Iceland", flag: "🇮🇸" },
    { name: "India", flag: "🇮🇳" },
    { name: "Indonesia", flag: "🇮🇩" },
    { name: "Iraq", flag: "🇮🇶" },
    { name: "Ireland", flag: "🇮🇪" },
    { name: "Italy", flag: "🇮🇹" },
    { name: "Kazakhstan", flag: "🇰🇿" },
    { name: "Kenya", flag: "🇰🇪" },
    { name: "Kosovo", flag: "🇽🇰" },
    { name: "Kuwait", flag: "🇰🇼" },
    { name: "Libya", flag: "🇱🇾" },
    { name: "Malawi", flag: "🇲🇼" },
    { name: "Malaysia", flag: "🇲🇾" },
    { name: "Mauritius", flag: "🇲🇺" },
    { name: "Moldova", flag: "🇲🇩" },
    { name: "Morocco", flag: "🇲🇦" },
    { name: "Mozambique", flag: "🇲🇿" },
    { name: "Netherlands", flag: "🇳🇱" },
    { name: "Nigeria", flag: "🇳🇬" },
    { name: "Norway", flag: "🇳🇴" },
    { name: "Oman", flag: "🇴🇲" },
    { name: "Pakistan", flag: "🇵🇰" },
    { name: "Poland", flag: "🇵🇱" },
    { name: "Portugal", flag: "🇵🇹" },
    { name: "Republic of the Congo", flag: "🇨🇬" },
    { name: "Réunion", flag: "🇷🇪" },
    { name: "Romania", flag: "🇷🇴" },
    { name: "Russia", flag: "🇷🇺" },
    { name: "Rwanda", flag: "🇷🇼" },
    { name: "Saudi Arabia", flag: "🇸🇦" },
    { name: "Senegal", flag: "🇸🇳" },
    { name: "Serbia", flag: "🇷🇸" },
    { name: "Slovakia", flag: "🇸🇰" },
    { name: "Somalia", flag: "🇸🇴" },
    { name: "South Africa", flag: "🇿🇦" },
    { name: "Spain", flag: "🇪🇸" },
    { name: "Eswatini", flag: "🇸🇿" },
    { name: "Sweden", flag: "🇸🇪" },
    { name: "Syria", flag: "🇸🇾" },
    { name: "Tanzania", flag: "🇹🇿" },
    { name: "Tunisia", flag: "🇹🇳" },
    { name: "Turkey", flag: "🇹🇷" },
    { name: "Ukraine", flag: "🇺🇦" },
    { name: "United Arab Emirates", flag: "🇦🇪" },
    { name: "United Kingdom", flag: "🇬🇧" },
    { name: "United States", flag: "🇺🇸" },
    { name: "Uzbekistan", flag: "🇺🇿" },
    { name: "Zambia", flag: "🇿🇲" },
    { name: "Zimbabwe", flag: "🇿🇼" },
] as const;

export type Country = {
    name: string;
    flag: string;
};

export const getFlagForCountry = (countryName: string): string | null => {
    if (!countryName) return null;

    const normalizedCountryName = countryName.trim().toLowerCase();

    const exactMatch = AVAILABLE_COUNTRIES.find(
        country => country.name.toLowerCase() === normalizedCountryName
    );

    if (exactMatch) {
        return exactMatch.flag;
    }

    const partialMatch = AVAILABLE_COUNTRIES.find(country => {
        const countryLower = country.name.toLowerCase();
        return countryLower.includes(normalizedCountryName) ||
            normalizedCountryName.includes(countryLower);
    });

    if (partialMatch) {
        return partialMatch.flag;
    }

    return null;
};

export const hasFlag = (countryName: string): boolean => {
    return getFlagForCountry(countryName) !== null;
};

export const getAvailableCountries = (): Country[] => {
    return [...AVAILABLE_COUNTRIES].sort((a, b) => a.name.localeCompare(b.name));
};

export const normalizeCountryName = (countryName: string): string => {
    if (!countryName) return "";
    return countryName.trim().toLowerCase().replace(/\s+/g, "-");
}; 