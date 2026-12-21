// The fresh tests' listings files in the order the tests ran. A test drops an ad as a repeat only if an
// earlier test priced it: a later test that happens to find the same ad doesn't change an earlier result.
// (Other *_listings.csv files, such as the Edmunds ones, always count as earlier.)
export const ORDER = [
  "carscom_listings.csv", "fresh_listings.csv", "third_listings.csv", "fourth_listings.csv", "fifth_listings.csv", "sixth_listings.csv",
  "seventh_listings.csv", "eighth_listings.csv", "ninth_listings.csv", "tenth_listings.csv", "eleventh_listings.csv", "twelfth_listings.csv",
  "thirteenth_listings.csv", "fourteenth_listings.csv", "fifteenth_listings.csv", "sixteenth_listings.csv", "seventeenth_listings.csv",
  "eighteenth_listings.csv", "nineteenth_listings.csv", "twentieth_listings.csv", "twentyfirst_listings.csv", "twentysecond_listings.csv",
  "twentythird_listings.csv", "twentyfourth_listings.csv", "twentyfifth_listings.csv", "twentysixth_listings.csv", "twentyseventh_listings.csv", "twentyeighth_listings.csv", "twentyninth_listings.csv", "thirtieth_listings.csv", "thirtyfirst_listings.csv", "thirtysecond_listings.csv", "thirtythird_listings.csv", "thirtyfourth_listings.csv", "thirtyfifth_listings.csv", "thirtysixth_listings.csv", "thirtyseventh_listings.csv", "thirtyeighth_listings.csv", "thirtyninth_listings.csv", "fortieth_listings.csv",
];
export const earlierFiles = (own, files) => {
  const i = ORDER.indexOf(own);
  return files.filter((f) => f !== own && (i < 0 || !ORDER.includes(f) || ORDER.indexOf(f) < i));
};
