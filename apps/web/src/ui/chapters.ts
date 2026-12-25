import lifecycle from "../../../../contracts/lifecycle.json";

/** One invented Page for each chapter. In the first four, a guardian is writing. */
const PAGES: Record<string, { date: string; title: string; body: string; next: string }> = {
  first_pages: { date: "3 June", title: "Drew our street", body: "Every house had a face. Ours was smiling and wore a hat. I wrote down what she said so she can read it one day.", next: "Find the box of crayons" },
  wonder: { date: "19 August", title: "The shadow clock", body: "We put stones where the shadow fell, every hour. They made a curve, not a line. We are still arguing about why.", next: "Try it again in winter" },
  bloom: { date: "7 October", title: "Comic, page five", body: "The robot can cook now, but everything tastes of metal. She says that is the whole point of the story.", next: "Ink page six" },
  aura: { date: "22 January", title: "Practice", body: "Her voice cracked on the high part. Meera told her to keep the crack. She asked me to write that down.", next: "Pick two songs" },
  horizon: { date: "11 May", title: "Open day", body: "The labs were loud and nobody apologized for it. I could work somewhere like that.", next: "Compare three courses" },
  rise: { date: "30 November", title: "First salary", body: "Bought my mother a pressure cooker. She cried in the shop and then checked the price.", next: "Say one thing in Monday's meeting" },
  momentum: { date: "8 March", title: "The small table", body: "Moved the ironing off it. Put a plant there so nobody puts it back. This is where I write now.", next: "One page every Sunday" },
  rooted: { date: "14 July", title: "The list", body: "Budgets, transport, two exams, one hospital. Ten years of that is called project management.", next: "Ask Farah about her office" },
  flourish: { date: "2 February", title: "Stall number nine", body: "Sold every jar of lime pickle by noon. A man asked who my supplier was. I said, my roof.", next: "Price the bigger jars" },
  evergreen: { date: "26 December", title: "How we crossed the river", body: "The children think there was always a bridge. I am going to tell them about the boat, and about the goat in the boat.", next: "Record it in my own voice" },
};

export const CHAPTERS = lifecycle.stages.map((stage) => ({
  id: stage.id,
  label: stage.label,
  ages: stage.maxAge === null ? `${stage.minAge} and on` : stage.minAge === 0 ? `Up to ${stage.maxAge}` : `${stage.minAge} to ${stage.maxAge}`,
  ...PAGES[stage.id]!,
}));
