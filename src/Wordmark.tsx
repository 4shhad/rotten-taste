// Original display lettering. Shared lowercase cuts keep the two words in rhythm.
const t =
	"M0 11Q6 9 9 3H11L10 10H15L14 12H10L8 24Q7 30 13 24L14 25C10 33 -1 33 1 24L3 12H0Z";
const e =
	"M8 22C8 29 14 28 18 24L19 25C12 36 -2 32 1 19C4 6 23 6 20 15Q19 21 8 22ZM8 20C15 19 16 7 12 12Q9 15 8 20Z";
export function Wordmark() {
	return (
		<div className="roomTitle">
			<svg
				viewBox="-1 0 235 38"
				role="img"
				aria-label="Rotten Taste"
				fill="currentColor"
				fillRule="evenodd"
				stroke="none"
			>
				<title>Rotten Taste</title>
				<g transform="translate(5 1) skewX(-6)">
					<path d="M1 2H18C35 2 30 17 18 17C27 20 17 36 33 33C9 42 20 17 12 18L10 27Q10 29 14 29V30H-2L-1 29Q2 29 3 26L7 6Q7 3 1 4ZM12 16C21 16 24 1 15 4Z" />
					<path
						transform="translate(25)"
						d="M1 20C4 5 25 6 22 20C19 35 -2 35 1 20ZM9 20C6 33 12 32 14 20C17 7 11 8 9 20Z"
					/>
					<path transform="translate(47)" d={t} />
					<path transform="translate(60)" d={t} />
					<path transform="translate(73)" d={e} />
					<path
						transform="translate(94)"
						d="M0 13L10 9L9 15C14 7 24 8 21 18L19 26Q19 29 23 25L24 26C19 33 10 32 12 25L14 16C15 10 10 15 9 19L7 30H0L3 15Z"
					/>
					<path
						transform="translate(131)"
						d="M1 2Q12 3 30 1L28 12H27Q26 3 20 4L15 26Q14 29 20 29V30H1L2 29Q7 29 8 25L12 4Q5 4 0 13H-1Z"
					/>
					<path
						transform="translate(152)"
						d="M16 11L23 9L20 26Q20 29 24 25L25 26Q18 35 13 28C5 35 -2 29 2 19Q6 8 16 11ZM15 13C11 10 5 29 10 27Q14 26 15 13Z"
					/>
					<path
						transform="translate(177)"
						d="M18 11L17 17H16C14 7 4 12 12 17C26 25 10 34 0 30L1 23H2C5 34 15 29 7 24C-6 16 7 6 18 11Z"
					/>
					<path transform="translate(196)" d={t} />
					<path transform="translate(209)" d={e} />
				</g>
			</svg>
			<small>A home for your questionable taste.</small>
		</div>
	);
}
