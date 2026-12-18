/** q question, o options, a index of the right one, e explanation, s source. */
export interface Question { q: string; o: string[]; a: number; e: string; s: string }
export const QUIZ: Question[] = [
  {
    q: "Player A scored 20 of their team’s 80 goals. Player B scored 12 of 25. Whose team relied more on one scorer?",
    o: [
      "Player A’s, because 20 is more than 12",
      "Player B’s, at 48% of the goals",
      "They relied equally"
    ],
    a: 1,
    e: "A’s share is 25%, B’s is 48%. B’s club leaned harder on one player, although that does not prove B is the better striker.",
    s: "Invented scenario"
  },
  {
    q: "A centre-back makes 9 clearances a match, the most in the league. What does that tell you first?",
    o: [
      "They are the best defender in the league",
      "Their team probably spends a lot of time under pressure",
      "They cannot pass"
    ],
    a: 1,
    e: "Clearance volume follows workload. Duel success and possession-adjusted numbers say more about quality.",
    s: "Concept"
  },
  {
    q: "Two players each win 3 tackles per 90. One team has 65% possession, the other 35%. Who is more active relative to their chances to tackle?",
    o: [
      "The player in the 65% team",
      "The player in the 35% team",
      "No difference"
    ],
    a: 0,
    e: "With 65% of the ball there are fewer moments to defend. Adjusted, 3 tackles become 4.3 there and 2.3 in the 35% team.",
    s: "Invented scenario"
  },
  {
    q: "A forward has 4 goals from 9.0 xG. What is the most reasonable reading?",
    o: [
      "They get into good positions and finishing may recover",
      "They are a poor player",
      "xG must be wrong"
    ],
    a: 0,
    e: "Getting chances tends to repeat from season to season better than finishing runs do. Nine xG of chances has value.",
    s: "Concept"
  },
  {
    q: "A team wins 2.0 points per match with a midfielder and 1.0 without. What can you conclude?",
    o: [
      "The midfielder is worth one point per match",
      "There is an association worth investigating",
      "The midfielder is the best in the league"
    ],
    a: 1,
    e: "The matches missed may have been against stronger opponents, or with others injured too. That is why the model adjusts and still avoids causal claims.",
    s: "Invented scenario"
  },
  {
    q: "Which number best isolates a goalkeeper’s own work?",
    o: [
      "Clean sheets",
      "Goals prevented against post-shot xG",
      "Goals conceded"
    ],
    a: 1,
    e: "Post-shot xG accounts for how hard the shots were. Clean sheets and goals conceded also measure the defence.",
    s: "Concept"
  },
  {
    q: "A shot has an xG of 0.10. What does that mean?",
    o: [
      "It was struck at 10% power",
      "Similar shots are scored about 1 time in 10",
      "The keeper saves it 10% of the time"
    ],
    a: 1,
    e: "xG is the historical scoring rate of comparable chances.",
    s: "Concept"
  },
  {
    q: "How many clubs played in the 2025–26 Egyptian Premier League?",
    o: [
      "18",
      "20",
      "21"
    ],
    a: 2,
    e: "The league grew from 18 to 21 after relegation was cancelled the season before and three clubs came up.",
    s: "Verified: Wikipedia, 2025–26 Egyptian Premier League"
  },
  {
    q: "After the first phase in 2025–26, how did the Egyptian Premier League split?",
    o: [
      "Top 7 and bottom 14",
      "Top 6 and bottom 15",
      "Top 10 and bottom 11"
    ],
    a: 0,
    e: "Seven clubs went to the championship group, fourteen to the relegation group. Clubs therefore played different numbers of matches, which is why Tacticly measures playing time as a share.",
    s: "Verified: Wikipedia, 2025–26 Egyptian Premier League"
  },
  {
    q: "A ranking keeps the same leader in 95% of tested weight mixes. What does that mean?",
    o: [
      "95% chance they are truly the best",
      "The result does not depend much on the weights",
      "95% of fans agree"
    ],
    a: 1,
    e: "It measures robustness to our assumptions. If all versions share the same blind spot, they can all be wrong together.",
    s: "Concept"
  },
  {
    q: "Which attacking midfielder deserves more credit for creation?",
    o: [
      "10 assists from 5.0 xA",
      "5 assists from 9.0 xA",
      "Impossible to compare at all"
    ],
    a: 1,
    e: "The second one created far better chances; team-mates missed them. Assists depend on someone else’s finish.",
    s: "Invented scenario"
  },
  {
    q: "A defensive midfielder has no goals and no assists all season. Their impact score…",
    o: [
      "Must be low",
      "Can be among the highest in the league",
      "Cannot be calculated"
    ],
    a: 1,
    e: "The role is judged on recoveries, interceptions, tackles, progression and security on the ball. Goals are not in the formula for this role.",
    s: "Concept"
  }
];
