// Wikidata entity identity keeps the catalogue and the cover override independent.
const films = [
	["Q850159", "The General", "1926", "Clyde Bruckman and Buster Keaton", "a1"],
	["Q1483683", "Underworld", "1927", "Josef von Sternberg", "e6"],
	["Q1070484", "A Dog’s Life", "1918", "Charlie Chaplin", "c0"],
	[
		"Q1199039",
		"Our Hospitality",
		"1923",
		"Buster Keaton and John G. Blystone",
		"a3",
	],
	["Q1195998", "The Navigator", "1924", "Buster Keaton and Donald Crisp", "a0"],
	["Q17025816", "Miss Bluebeard", "1925", "Frank Tuttle", "d2"],
	[
		"Q2138984",
		"The Cameraman",
		"1928",
		"Buster Keaton and Edward Sedgwick",
		"a4",
	],
	["Q1140317", "Shoulder Arms", "1918", "Charlie Chaplin", "c3"],
	["Q966597", "One Week", "1920", "Eddie Cline and Buster Keaton", "a2"],
];
const posters = new Map(
	films.map(([id, , , , file]) => ["wd:" + id, "/room/" + file + ".jpg"]),
);
export const artwork = (item: { id?: string; cover: string }) =>
	item.cover || posters.get(item.id || "") || "";
export const dvdSelection = films.map(([id, title, year, creator]) => ({
	id: "wd:" + id,
	title,
	year,
	creator,
	source: "Wikidata",
	url: "https://www.wikidata.org/wiki/" + id,
}));
