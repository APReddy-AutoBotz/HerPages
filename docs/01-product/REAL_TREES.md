# Real trees for remarkable milestones

**Status on 2026-12-25: a plan.** Nothing in the app plants, promises or mentions a real tree. The feature flag `real_trees` is off, no partner has been contacted and no money has been spent.

## The idea

A flower on her plant stands for something remarkable: a milestone, or a goal she reached. The owner wants each of these to become a real tree, planted on her behalf with outside partners, so that what she achieves also leaves something growing in the world.

What she sees one day:

1. She reaches a goal, and a flower opens on her plant.
2. The app asks once: "Shall we plant a real tree for this one?" She can say no, and never be asked again.
3. The flower gets a small marker: asked for, then accepted by the partner, then planted. Planted appears only when the partner has sent proof, with the place, the kind of tree and a photograph of it.
4. Her plant screen shows how many real trees stand because of her. Nobody else sees that number.

## Proposed rules

**What counts.** A milestone Page or a reached goal, chosen by her. The app never judges whether something is remarkable enough and never reads her words to decide.

**How many.** At most three trees for one woman in a year, and a fixed monthly budget for everyone together. Without a limit, marking a milestone would become a way to print trees, and her Pages would stop being about her. The pilot decides whether three is right.

**Who pays.** HerPages or a sponsor pays, never the woman, and a tree is never a reason to buy a plan. A sponsor's name may stand beside a tree. It buys no information, no contact and no placement in her notebook. ([Monetization and metrics](MONETIZATION_AND_METRICS.md) already forbids selling an audience.)

**What leaves her phone.** One signed-in request that says "one tree, please". Not the milestone, its title, its date, her name, her town or her email. HerPages adds the requests together and orders a number of trees once a month, so the partner learns a quantity and nothing about anybody. A partner that insists on a name and an email for each tree is not suitable.

**Children.** Not offered in anything about a child. Requests need an adult account, like everything else that leaves the phone.

**Honest states.** Asked for, accepted, planted, and could not be planted. An accepted order is not a planted tree. If a tree is reported dead at a later check, the app says so in plain words and the partner replaces it under the contract. No claim about carbon is made.

**What it must not become.** No ranking, no comparison with others, no deadline, no "plant a tree today or lose it". Her plant grows whether or not real trees exist.

## Partners to talk to

Collected from the partners' own pages on 2026-12-25. Prices and claims are theirs and are not checked.

| Partner | What they say | What to ask |
|---|---|---|
| [SankalpTaru](https://sankalptaru.org/organise-a-corporate-tree-plantation-drive/), India | Rs. 100 to 200 for planting with a map position, Rs. 200 to 350 with two years of care. From 50 trees. A photograph and an own number for every tree, checks after 6, 12, 24 and 36 months. Mostly on farmers' land, for fruit income | May we order by number only? Can the proof arrive as a file or an interface? Can we choose land that belongs to women? |
| [Tree-Nation](https://docs.tree-nation.com/tree-nation-api-gifting-trees-integration-guide), worldwide | A finished interface with a test service. EUR 0.35 to 1.00 for a tree, mostly in Africa. Its example sends a name and an email for each tree | Is a request without a name and email accepted? Are there projects in India? |
| [Grow Billion Trees](https://growbilliontrees.com/collections/trees-for-corporates) and [Grow-Trees](https://www.grow-trees.com/), India | Company programs in India | Price, proof and survival checks, in writing |

**Recommendation:** begin with one Indian partner that shows each tree with a position and a photograph and checks it for at least two years, ordered by hand once a month. An automatic interface is worth building only when the pilot shows that women care about it.

**What a pilot costs.** With 100 women who each ask for two trees, and Rs. 350 for a tree with two years of care, Rs. 70,000. That is arithmetic with the highest price in that band, not an offer.

## Steps

1. The owner chooses a partner to talk to and a budget for the pilot.
2. A written agreement: price, kinds of trees that belong in that place, who owns the land, proof, survival checks, replacement, and that no personal data is exchanged.
3. Legal review of the promise to the women, sponsorship wording, tax and any rules for donations.
4. Build: a request that carries only a count, a monthly order made by a person, a page where the operations role enters the partner's proof, and the four states on the phone. All behind `real_trees`, which the service checks as well.
5. Try it with invented accounts, then with a small group that agreed to it. Ask whether the tree meant something to them.

## How we will know

Whether women choose the tree when asked, whether they come back to see it, and how many trees are alive after a year. Not how many milestones were marked: more marking is not a success.
