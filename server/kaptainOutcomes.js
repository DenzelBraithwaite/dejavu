// Keep the endings on the server until all captains have chosen an order.
// Each key matches the illustration for one particular sighting.
export const outcomes = {
  watch: {
    safe: 'The instant the cloth covers his eyes, the lookout lets go of the rope. Down on the rocks the siren is still moving her fingers, trying to finish the knot.',
    danger: 'The siren crooks a finger. The lookout cuts the last rope and the boats tumble into the surf, still full of sailors.'
  },

  wax: {
    safe: 'The last plug of wax goes in and the sleepwalkers stop at the rail. Below deck, the barrel maker rolls over and snores through the rest of her solo.',
    danger: 'The singing swells below deck. One by one the sailors climb the ladder, step over the rail and join the chorus underwater.'
  },

  shine: {
    safe: 'You brush tar over the shining mouth. It bites the end off the brush before the last stroke seals it shut.',
    danger: 'The mouth in the reflection opens wider than the ship. Hands reach out of the polished wood and pull sailors through it.'
  },

  bell: {
    safe: 'Wrapped in blankets, the bell gives a pathetic little thump. The siren stamps her foot and the crew cheerfully stamp back, just this once.',
    danger: 'The bronze shudders. Boots march across the deck in perfect time, right up to the rail and over it.'
  },

  steel: {
    safe: 'Steel slides into leather. A dozen tiny faces vanish with a single furious hiss, and the guards feel warmth return to their cheeks.',
    danger: 'In each shining blade a little pair of eyes blinks open. The guards freeze with their own swords still in their hands.'
  },

  gaze: {
    safe: 'Everyone studies their boots. Moodoo spends a full minute making increasingly rude faces before the snakes drag her back under.',
    danger: 'For one awful second the crew can count every snake on her head. Then the deck creaks under the weight of new statues.'
  },

  shade: {
    safe: 'The lantern beams cross. The long shadow snaps in two and scurries back up Moodoo’s legs like a frightened lizard.',
    danger: 'The grey line slips under a sailor’s heel. Stone races up his legs and spreads from shoulder to shoulder through the crowd.'
  },

  hiss: {
    safe: 'The drums shake dust from the mast. Moodoo’s snakes try to hiss louder, give up and tie themselves in knots around her ears.',
    danger: 'A hiss slips through the cabin walls. The last note of the violin hangs in the air as the bow turns to marble.'
  },

  mane: {
    safe: 'The gull flaps away a few feathers lighter. The horse waits for someone to grab its mane, then sinks with a disappointed snort.',
    danger: 'The first hand sticks fast. So does every hand that tries to pull it free. The horse dives with the whole rescue party.'
  },

  rope: {
    safe: 'The rope parts with a crack. The ship springs upright so fast the horse gets a faceful of its own wave.',
    danger: 'The rope sings under the strain. The horse dives again and the sea sweeps the back of the ship clean.'
  },

  herd: {
    safe: 'Under the cliffs the silver light cuts out. The whole stampede folds into one bewildered horse swimming in circles.',
    danger: 'Every splash catches the moonlight and grows another pair of hooves. A white stampede pours over the rail.'
  },

  armor: {
    safe: 'The horse hits iron with a sound like a church bell. It surfaces a little farther off and gives the ship a very wide berth.',
    danger: 'Hooves punch straight through the wooden side. A rush of seawater carries the watch below decks.'
  },

  depth: {
    safe: 'You back away just as the tide exposes a ridge of jagged teeth. The blue flames blink out, one by one, along its spine.',
    danger: 'The ship grinds to a stop. What looked like a sandbank opens its jaws beneath the deck.'
  },

  lamp: {
    safe: 'The sparks lose sight of their little yellow target. They gather around a passing firefly instead, much to its alarm.',
    danger: 'A single spark squeezes through the gap. Every lamp in the cabin erupts in blue fire.'
  },

  echo: {
    safe: 'The wall rushes left and you slip through on the right. A heartbeat later the flames make a perfect copy of your escape.',
    danger: 'The flames catch up with the wheel. A burning wall rolls over the deck before it can copy the next turn.'
  },

  keg: {
    safe: 'The barrel drifts clear and bursts into a fountain of blue stars. For once, the crew get to enjoy the fireworks.',
    danger: 'The fuse vanishes into the barrel. A flash punches through the ship’s side and sends burning planks spinning into the sea.'
  },

  reply: {
    safe: 'She tries every name on the crew list, then a few she makes up. When nobody answers, the river drains from the sailors’ lungs.',
    danger: 'She answers your greeting in your own voice. River water pours from the mouths of everyone who called back.'
  },

  hair: {
    safe: 'The hook comes up wearing a magnificent black wig. The wheel spins free and a very bald head ducks behind the stairs.',
    danger: 'One last twist of hair locks the wheel. The ship swings sideways into the rocks at the foot of the stairs.'
  },

  fiber: {
    safe: 'You take the bundle and press the fibers into the gap. The last few drops land in your palm. By the time you look up to thank her, she’s gone.',
    danger: 'You wave her away. She shrugs and walks down the steps into the sea. A plank gives way beneath your boots, and water floods the lower deck.'
  },

  stocked: {
    safe: 'You pull a bundle from your locker and pack the gap. “Good,” she says, tucking hers under her arm. “There’s another ship coming.”',
    danger: 'A second plank splits. The woman slips beneath the waves as the rush of water tears through the lower deck.',
    byOrder: {
      'Take her leak-sealing fibers': 'She catches you reaching for the bundle. “A whole locker full, and you’d still take my last handful? Greedy captain!” She yanks the threads. Every seam in the ship pulls open at once.'
    }
  },

  hatch: {
    safe: 'The hatch slams shut. A whole river crashes onto the lid and runs harmlessly over the sides, leaving a single wet footprint.',
    danger: 'The footprints reach the opening. A waterfall thunders into the cargo room and sweeps the watch away.'
  },

  knife: {
    safe: 'You catch a wrist inside the hollow of her back. Out tumbles a furious little man with a knife and a badly folded map.',
    danger: 'A second pair of hands slips out of her coat. By the time the blade catches the light, the ambush is underway.'
  },

  reef: {
    safe: 'You swing left. A row of black rocks breaks the surface on the right, exactly where her tail is still pointing.',
    danger: 'The tail flicks once more. A reef tears through the planks on the right and the sea comes rushing in.'
  },

  gap: {
    safe: 'A tiny boat disappears into the cut. A minute later its crew wave from open water on the far side, already arguing over who gets to name the passage.',
    danger: 'Loose stone gives way at the mouth of the uncharted cut. The rockslide sends a wave of splinters across the deck.'
  },

  vine: {
    safe: 'The guide falls silent. The vines pause halfway up the mast, then curl back into the mangroves as quietly as they came.',
    danger: 'She calls out one more direction. The vines leap from the mast and drag sailors screaming into the trees.'
  },

  threads: {
    safe: 'The sail drops and the sailors land in a heap. At the other end of the web, the Silk Widow tumbles out of her boat like a puppet with its strings cut.',
    danger: 'The sail fills again. The silk pulls tight and the sailors rise like marionettes. The Widow gives a little bow as the wind carries them away.'
  },

  boots: {
    safe: 'The silk melts into milky streaks in the seawater. The cook gets his boot back, though something inside it is still wriggling.',
    danger: 'The silk climbs from ankle to throat. The trader reels in her catch and stacks the fresh cocoons neatly in her boat.'
  },

  oil: {
    safe: 'The flame dies a breath before the first drop hits. The trader waits for the explosion, then quietly starts rowing away.',
    danger: 'The drop lands. A thin line of fire races up the web and the whole rigging bursts into flame.'
  },

  eggs: {
    safe: 'Nobody moves. A thousand tiny taps slow to a stop. When the tide turns, the eggs roll quietly out through the drains.',
    danger: 'A board creaks under a boot. The deck turns black with hatchlings, all racing toward the last place they felt a heartbeat.'
  },

  sand: {
    safe: 'Water runs out of the prisoner’s sleeves. Then nine wet tails burst out of the uniform. Your navigator brushes sand off the map and asks for the wheel back.',
    danger: 'The dripping officer flashes a mouthful of fox teeth and spins the wheel hard toward the rocks.'
  },

  flour: {
    safe: 'The dry officer sneezes out a cloud of flour. When it clears, a white fox sits in the cuffs. The real navigator asks for a towel.',
    danger: 'A trail of flour leads to the wheel. The fox shakes off its disguise just as the ship strikes the reef.'
  },

  wheel: {
    safe: 'Nine hairs snap like harp strings. The wheel falls still and somewhere behind you a fox yelps nine times.',
    danger: 'The fox flicks its tail. The wheel spins so fast the handles blur, and the ship throws the deck crew into the sea.'
  },

  cub: {
    safe: 'The cub wriggles free. Nine tails wrap around it like a blanket, and the claws at your navigator’s throat withdraw.',
    danger: 'The cub cries again. The stranger’s face splits into a snarl and nine tails lash across the deck.'
  },

  falls: {
    safe: 'Both anchors bite. The ship stops with its nose over the waterfall, close enough to see a rainbow beneath the deck.',
    danger: 'The current wins. For a moment the ship hangs perfectly still in empty air. Then comes the drop.'
  },

  away: {
    safe: 'The clash rings down the channel. The herd bolts away in a thunder of hooves, leaving a clear stretch of water behind it.',
    danger: 'The herd wheels around in the narrow channel. Hooves drum across the deck before there’s room to turn.'
  },

  chain: {
    safe: 'The loose chain rattles over the side. The pony shoots backward in a shower of foam, still biting down on the last link.',
    danger: 'The chain draws tight. The front of the ship plunges beneath the surface and the sea rolls the length of the deck.'
  },

  toward: {
    safe: 'You slip past the lead pony’s nose. A heartbeat later the foam behind you hardens into a perfect stone cast of your wake.',
    danger: 'The herd surges forward. Stone closes around the ship from behind as the first hooves hit the rail.'
  },

  voice: {
    safe: 'The forest begs for the password in your first mate’s voice. The real one makes a gesture so rude that the trees go silent.',
    danger: 'The forest repeats the secret word. The gate swings open and a crowd of things wearing your first mate’s face rushes through.'
  },

  roots: {
    safe: 'The barrel splashes down. Every root lets go of the ship to chase it, and the forest drifts away with a satisfied gurgle.',
    danger: 'The last barrel cracks. Still thirsty, the roots wrap around the sailors who came to save it.'
  },

  north: {
    safe: 'You hold a course by the stars. The forest spins faster and faster until the tallest tree topples over, taking the compass needle with it.',
    danger: 'The compass leads the ship in a tightening circle. Branches close overhead and roots punch up through the floor.'
  },

  axe: {
    safe: 'The axe comes free. The tree springs upright and flings a startled flock of seabirds halfway across the bay.',
    danger: 'The tree rolls with the next wave. The buried axe acts like a can opener, peeling the bottom off the ship.'
  },

  heat: {
    safe: 'Her bronze foot lands on stone with a shower of sparks. She looks down at the unburned deck, mutters something about cheap tricks and hops overboard.',
    danger: 'Her next step burns straight through the boards. Fire follows the trail of glowing footprints into the sleeping quarters.'
  },

  iron: {
    safe: 'The shield clicks shut around her shin. A cloud of nails drops out of the air and the carpenter dives for his hammer.',
    danger: 'Every nail on the ship tears free at once. The planks separate like the ribs of an opening fan.'
  },

  horns: {
    safe: 'You catch the prisoner trying to fold a third horn under his cap. Upstairs, his twin lets out the very same indignant squeak.',
    danger: 'The prisoner slips through the bars as a shadow. A second set of horns rises behind the crew just as the visitor charges.'
  },

  broth: {
    safe: 'The cook lifts the lid. One whiff of garlic and Empusa bares a pair of long, white fangs. “You said it was onion!” she shrieks, unfolding two leathery wings and vanishing into the night.',
    danger: 'Empusa waits until the cook turns away. Then the fangs come out. She leaves a bloody napkin folded beside her untouched bowl and takes off into the night.'
  },

  beat: {
    safe: 'The drummer skips a beat, then throws in a ridiculous little flourish. The spell breaks and the dancer trips over her own feet.',
    danger: 'The sailors march on, unable to stop. Every beat leaves a darker footprint until the line of prints ends at the rail.'
  },

  worms: {
    safe: 'Tiny teeth snap against thick leather. The dancer gathers up what’s left of her skirt and slips, barefoot, into her own swarm.',
    danger: 'The black worms find bare skin. They swell like drops of ink and pull their victims down through the gaps in the deck.'
  },

  gust: {
    safe: 'The sails fall limp. The great whirlpool dwindles to a little dimple, leaving the dancer spinning furiously in water barely deep enough to cover her ankles.',
    danger: 'The next gust fills the sails. The whirlpool yawns open and swallows the front of the ship in a roaring spiral.'
  },

  links: {
    safe: 'The broken chain slides off her ankle. She taps out a little thank-you on the side of the ship as it rises back to the surface.',
    danger: 'The chain jerks tight. Her last three steps vanish underwater and the ship follows her down.'
  },

  flee: {
    safe: 'The beast leaps after you. Its chain catches halfway across the sand and it lands nose first in the surf. On the eastern bank the scout finally stops running.',
    danger: 'The beast prowls the western crossing as the tide cuts off the escape route. Anyone still on that side is within reach of its jaws.'
  },

  hunt: {
    safe: 'You reach the western bank just as the sea closes over the path. Across the water the scout turns, knife in hand, and realizes he’s stranded.',
    danger: 'The scout doubles back through the spray. His knife flashes in the crush of sailors trying to get off the disappearing sand.'
  },

  climb: {
    safe: 'A wet hand curls over the rail and meets the guard’s boot. The scout drops back into the sea with a remarkably undignified splash.',
    danger: 'A bare foot lands silently on deck. While all eyes are on the beach, the scout goes to work behind them.'
  },

  tide: {
    safe: 'As the sand dries, the little whirlpools collapse one by one. You walk across on dry prints barely deep enough to hold a coin.',
    danger: 'The first wet footprint opens like a drain. The others join it, pulling the crossing apart beneath the crew.'
  },

  tongue: {
    safe: 'Pinned to the boards, the tongue twitches once. A muffled “Ow!” comes from behind the door, followed by the sound of something scrambling up the wall.',
    danger: 'The forked tip finds a bandage. The tongue lashes around the wounded and pulls them under a gap barely a finger wide.'
  },

  ceiling: {
    safe: 'The bar drops into place. Something heavy lands on the hatch, tries the handle politely, then scuttles away across the roof.',
    danger: 'The hatch swings open. A long pale shape drops into the middle of the room and the lamps go out.'
  },

  dawn: {
    safe: 'Sunlight pours over the beds. The shadow shrinks to the size of a postage stamp and slips between the boards, smoking at the edges.',
    danger: 'The shadow flows around the one bright bed. In the darkness beyond it, blankets flatten one after another.'
  },

  sample: {
    safe: 'No blood goes through the slot. The voice inside tries to finish the doctor’s laugh, gets stuck on the first syllable and dissolves into a wet cough.',
    danger: 'A drop slides through the slot. Two identical doctors step onto the deck a minute later. Both insist the crew need an examination.'
  },

  fuse: {
    safe: 'The cradle hits the sea and blows a neat round hole in a passing wave. A tiny brass gear lands in your hat.',
    danger: 'The ticking stops. A second blast follows the first as the fire reaches the gunpowder store.'
  },

  cry: {
    safe: 'The false wail carries across the water. Lamia dives after it, shedding her veil and six feet of snakeskin. The baby sleeps through the whole thing.',
    danger: 'The baby cries out. Lamia follows the sound with terrifying speed, sweeping sailors aside with her coils.'
  },

  vent: {
    safe: 'The vents slam shut on the tip of a scaly tail. The figure by the cradle flickers out as an angry hiss rattles through the pipes.',
    danger: 'The veiled figure melts into empty air. Lamia drops from the ceiling behind the crew, already uncoiling for the strike.'
  },

  barrels: {
    safe: 'The wedges hold. The woman lets go of the door, picks up the baby and whispers a tired thank-you through a mouthful of very sharp teeth.',
    danger: 'The next roll sends the barrels through the door. The woman throws herself in front of the child as the room fills with flying timber.'
  },

  flag: {
    safe: 'The raft drifts away flying your flag. The dead fleet fires a magnificent broadside at six planks and a bedsheet while you slip between the ships.',
    danger: 'Every cannon follows the flutter of your flag. The admiral brings his baton down and the sky turns black with iron.'
  },

  drum: {
    safe: 'The last beat echoes across the water. Halfway through a turn, the dead ships stop nose to nose. You slide through the gap to the sound of the admiral snapping his baton.',
    danger: 'One last drumbeat brings the ships together. Iron hulls grind against both sides of your ship until the deck buckles.'
  },

  guns: {
    safe: 'You cut across the front guns. A dead gunner is still ramming home his next shot when you pass close enough to tip your hat.',
    danger: 'The front guns finish loading. Fire runs down the line again, and this time your ship is in the middle of it.'
  },

  white: {
    safe: 'The dead lower their guns and salute. As you pass, the admiral removes his hat. Tucked inside is a scrap of the same faded white cloth.',
    danger: 'The moment for a truce passes. The admiral returns his hat to his skull and orders every gun to fire.'
  },

  cold: {
    safe: 'Cold water rushes through her gills. The furnace glow fades to a dull red and the great coils slide off the ship in a cloud of steam.',
    danger: 'Her gills flare white. The water trapped between her coils boils and a wave of steam tears across the deck.'
  },

  tick: {
    safe: 'The clock sinks, ticking steadily. She follows it into the deep. Long after the sea goes quiet, the alarm goes off somewhere far below.',
    danger: 'She feels the pounding of feet through the planks. Her jaws close around the loudest part of the deck.'
  },

  mast: {
    safe: 'The mast falls with a thunderous crack. Suddenly free of the strain, the ship springs upright. The leviathan swims off triumphantly carrying a very large stick.',
    danger: 'The mast bends one last inch. A crack races the length of the ship and daylight shines through the floor below.'
  },

  calf: {
    safe: 'The net falls open. A tiny snout nudges an enormous one, and the mother gently sets the ship back on the water before they dive together.',
    danger: 'The calf cries through the mesh. Its mother tears into the ship to reach it, scattering beams and sailors across the waves.'
  },

  ripples: {
    safe: 'The oars break the reflection into a thousand pieces. A thousand tiny cannonballs patter against the ship like rain and melt away.',
    danger: 'The water goes still beneath the guns. This time the cannonballs hold their shape all the way through the deck.'
  },

  mirror: {
    safe: 'Your empty guns point at the stars. The double fires straight down through its own deck and vanishes in a very surprised puff of smoke.',
    danger: 'The mirrored guns stay level. For a fraction of a second you see your own face behind the match that lights the fuse.'
  },

  cloud: {
    safe: 'The cloud slides over the moon. The other ship fades from the top down, leaving a row of bewildered boots standing on the water for one last second.',
    danger: 'Moonlight keeps the double solid. Its crew throw grappling hooks across the gap and climb aboard to take their places.'
  },

  shard: {
    safe: 'The compass glass shatters. The other ship folds inward like a paper model until it fits inside the broken case. The needle finally points north.',
    danger: 'One final flash brings the two ships together. For a moment every sailor stands face to face with a double. Then the reflections reach out.'
  }
};
