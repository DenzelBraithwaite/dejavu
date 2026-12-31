// Losses follow the four printed orders. Zero means safe. A raid always spares the captain.
function creature(name, sighting, fieldNotes, orders, ...situations) {
  // Attach costs before shuffling so a button always carries its own consequence.
  const variants = situations.map(({ losses, ...details }) => {
    const costs = Object.fromEntries(orders.map((order, index) => [order, losses[index]]));

    return { ...details, costs };
  });

  return { name, sighting, fieldNotes, orders, situations: variants };
}

function wreck(clue, losses, explanation) {
  return { clue, losses, explanation, lethal: true };
}

function raid(clue, losses, explanation) {
  return { clue, losses, explanation, lethal: false };
}

export const chapters = [
  [
    creature('Woowee', 'A siren perches on the breakers.',
      'Watch who resists her. She can travel by sight, sound or reflected light. Sometimes the ship itself sings back.',
      ['Blindfold the lookout', 'Seal ears with wax', 'Tar the polished hull', 'Muffle the ship’s bell'],
      raid('The lookout alone begins untying the boats. He lost his hearing years ago. Below, the crew can hear every note but cannot see her.',
        [0, 18, 8, 8], 'Only the man who could see her was affected. Covering his eyes broke the spell.'),
      raid('In the dark hold, sailors rise together. The cooper sleeps through it beside them, two scraps of candle stub still tucked in his ears.',
        [12, 0, 12, 6], 'The cooper’s earplugs protected him even below deck.'),
      wreck('Her lips are still. A sailor leaning out sees a second mouth opening in the shine beneath his boots. A smear of pitch cuts it in half.',
        [12, 24, 0, 8], 'Pitch blocked the image on the hull. Covering one lookout leaves the rest exposed.'),
      raid('She stops singing. The crew take one step every half hour, then two at the hour. The timekeeper feels the bronze tremble through his gloves even with his ears plugged.',
        [16, 16, 8, 0], 'The watch bell repeats her call through the deck. Earplugs cannot stop the vibration.')
    ),
    creature('Moodoo', 'A crown of snakes rises over the bow.',
      'A gaze can bounce. Check what the victims share, especially when their eyes are shut.',
      ['Sheathe every sword', 'Order eyes down', 'Flood the deck with light', 'Beat the drums'],
      wreck('The guards stand with their backs to her, faces bent over newly sharpened steel. Their cheeks turn grey. The cook holds a blackened cleaver and stays pink.',
        [0, 24, 24, 12], 'The bright blades reflected her face into lowered eyes.'),
      wreck('Anyone who meets her eyes stiffens. Her snakes are asleep and the deck is dull with salt.',
        [12, 0, 24, 12], 'Without a reflection, avoiding her gaze is enough.'),
      raid('At noon all was well. At dusk a grey line reaches from her feet toward the crew. Where two lanterns overlap, the line breaks.',
        [24, 24, 0, 12], 'Light from several sides erases the shadow carrying the curse.'),
      wreck('The caged parrot turns to stone under its blanket. The fiddler survives until his last loud chord dies away. Then comes a hiss.',
        [12, 24, 12, 0], 'The curse reached a covered cage by sound. Drowning out the hiss stops it.')
    ),
    creature('Kelpie', 'A white horse swims alongside.',
      'Look for the point of contact. Some horses need a grip, others need a clear patch of sky.',
      ['Haul it aboard by the mane', 'Cut the towline', 'Sail under the cliffs', 'Turn the armored bow toward it'],
      raid('It drifts lazily, ignoring the ship. A gull lands on its neck and beats its wings in vain. Only the feathers touching the horse stay behind.',
        [10, 0, 0, 0], 'The mane traps anything that touches it. Any order that keeps hands clear is safe.'),
      raid('The stern dips whenever the horse dives. A taut line runs from its teeth to the rear cleat. The knot is under too much strain to undo.',
        [24, 0, 18, 24], 'The horse was dragging the stern down by the rope.'),
      wreck('One horse enters the moonlit channel. Two emerge. Four reach the next patch of silver. Under the overhang there is still just one.',
        [24, 12, 0, 18], 'Shade prevents the herd multiplying.'),
      raid('It charges whichever part of the ship faces it. Three planks splinter. The only iron plating aboard is under the figurehead.',
        [24, 18, 18, 0], 'The figurehead sits at the bow. Its armor takes the impact.')
    ),
    creature('Lantern Fry', 'Small blue flames mark a path through the fog.',
      'These lights mimic motion with a delay and feed on exposed flames. Test the water before trusting their route.',
      ['Back into deep water', 'Extinguish the lamps', 'Feint left then turn right', 'Push the barrel away'],
      raid('The lights promise a channel ahead. The sounding rope went slack at six knots, then four, then two. Behind you it still takes all twelve.',
        [0, 18, 24, 18], 'Less rope means less depth. Only the water behind has been measured safe.'),
      raid('The sparks drift past dark windows. A sailor cracks a lantern shutter and a swarm dives for the gap. The dark open sea behind you is clear of sparks.',
        [0, 0, 8, 8], 'Put out the light or retreat beyond the swarm.'),
      raid('A wall of flame bars the way. It slides left a breath after your wheel turns left, then right a breath after you turn right. Behind you lies a reef.',
        [24, 12, 0, 12], 'The delayed copy leaves a gap opposite the first turn.'),
      wreck('A powder keg bobs alongside. A blue spark clings to its short fuse. The keg follows every turn, wedged against the hull.',
        [24, 24, 24, 0], 'Only separating the keg from the ship moves the explosion away.')
    ),
    creature('Rusalka', 'A woman waves from a submerged staircase.',
      'She can warn as well as hunt. Oakum is fiber used to seal planks. A spoken reply can bind a sailor.',
      ['Answer her greeting', 'Free the rudder with a hook', 'Accept her oakum', 'Seal the hold'],
      raid('She calls each sailor by name. Two call back and cough up river water. Everyone else carries on working in peace.',
        [8, 0, 0, 0], 'Only answering her call opens the lungs to the river.'),
      raid('The wheel kicks back. The more you fight it, the tighter it gets. A comb hauled up from beneath the stern comes back tangled in wet hair.',
        [18, 0, 12, 12], 'Unwinding the hair frees the steering gear.'),
      raid('She points below the waterline. A twist of fiber in her hand fits the leaking seam exactly. Your repair locker is empty.',
        [18, 12, 0, 18], 'She brought the packing needed to plug the leak.'),
      wreck('The sea is calm, yet every wet footprint she leaves spills another bucket of water. The trail ends at the open cargo hatch.',
        [24, 16, 16, 0], 'Closing the hatch keeps the flood out of the hold.')
    )
  ],
  [
    creature('Huldra', 'A castaway offers to guide you past the mangroves.',
      'Her tail senses reefs. Trust recent physical evidence over old charts and watch what happens when she speaks.',
      ['Search her hollow back', 'Steer away from her tail', 'Send a scout boat', 'Use hand signals'],
      raid('She raises both empty hands. A blade flashes between her shoulder blades and a second pair of boots shifts inside her coat.',
        [0, 24, 24, 16], 'A second person is hiding inside her hollow back.'),
      wreck('The tiller is yours. Twice her tail flicks left just before rocks scrape the port side. Now it flicks right. You have seconds.',
        [36, 0, 36, 24], 'Her tail points toward danger. The next reef is to starboard.'),
      raid('Your chart is older than the quarry. Fresh stone dust pours from a gap marked solid cliff. From deck level you cannot see how far it goes.',
        [12, 12, 0, 12], 'A small boat can check whether the new cut goes all the way through.'),
      raid('She points out a channel and nothing happens. She names it and vines climb a foot. You need silent directions or a way to chart the route yourself.',
        [24, 24, 0, 0], 'Her voice feeds the vines. Signals or an independent scout keep her silent.')
    ),
    creature('Silk Widow', 'A silk trader docks a skiff against your hull.',
      'Her silk dissolves in brine. A taut web transmits movement from one end to the other.',
      ['Lower the mainsail', 'Wash the deck with seawater', 'Snuff the lamp', 'Stand perfectly still'],
      wreck('Each gust lifts sailors off their feet. Threads run from their collars to the highest spread of canvas. There is no slack even when the men stand still.',
        [0, 18, 30, 36], 'Taking down the sail removes the force lifting the crew.'),
      wreck('The crew are ankle deep in silk. The only free boot belongs to a man standing in a puddle left by a breaking wave.',
        [24, 0, 24, 18], 'Salt water dissolves the bindings.'),
      raid('A web glistens with oil above an open lamp. The lamp is fixed to the mast. The first drop swells directly over the flame.',
        [36, 24, 0, 36], 'The flame must be out before the oil falls. Washing the floor leaves the lamp lit.'),
      raid('The trader has gone. A thousand eggs twitch under the planks at a footfall. Wind, light and spray pass without a stir. Every station is several steps away.',
        [18, 18, 18, 0], 'Footfalls wake the brood. Moving to any station disturbs it.')
    ),
    creature('Nine Tails', 'A fox wearing your navigator’s face asks for the helm.',
      'The fox borrows appearances. Use the timing of a transformation to work out which double could be real.',
      ['Detain the wet double', 'Detain the dry double', 'Sever the hairs on the wheel', 'Release the cub'],
      wreck('At the end of the watch your navigator steps out of the dry chart room, shaking sand from a freshly blotted chart. A fox climbs out of the sea. Two identical officers emerge, one dripping and one dusty.',
        [0, 36, 24, 24], 'Only the fox came aboard wet.'),
      raid('You just hauled your navigator out of the sea. A fox sleeping in the flour bin disappears. Two officers demand command, one dripping and one dusted white.',
        [36, 0, 24, 24], 'This time the wet officer is yours. The flour gives away the fox.'),
      wreck('Both officers step away on command. The spokes keep turning. Nine thin lines tighten between the wheel and a twitching tail.',
        [18, 18, 0, 30], 'The fox controls the helm through the hairs, even at a distance.'),
      raid('A cub whimpers in your net. Each time you loosen a knot, the stranger lifts another claw from your navigator’s throat.',
        [36, 36, 24, 0], 'The fox is bargaining for its young.')
    ),
    creature('Púca', 'A black pony trots along a ribbon of foam.',
      'A startled herd bolts straight ahead. Its wake can turn solid. Check where the herd is facing before making noise.',
      ['Drop both anchors', 'Clash the cutlasses', 'Slip the anchor chain', 'Cross ahead of it'],
      raid('The current carries you toward a waterfall faster than you can sail. Both anchors are aboard and the bottom is within reach.',
        [0, 30, 36, 36], 'You need a hold on the riverbed before the falls.'),
      wreck('The herd blocks a narrow channel, facing away. A dropped iron pan sends the nearest pony galloping straight ahead. The rest stay put.',
        [18, 0, 18, 36], 'A louder metallic crash sends the whole herd away from you.'),
      raid('Your only deployed anchor is rising against the current. Teeth grip the chain and the bow is being dragged under. The spare has no chain.',
        [36, 30, 0, 36], 'Releasing the loaded chain cuts the only link to the pony.'),
      wreck('The herd faces your hull. You have room to pass in front. Behind it the foam turns to stone. A dropped iron pan makes the lead pony lunge toward you.',
        [24, 36, 24, 0], 'Cross the open water before it hardens. A scare would send the herd into you.')
    ),
    creature('Leshy', 'Your first mate calls from a forest growing out of the sea.',
      'This forest can imitate voices and turn a compass. Fixed stars and physical tracks are harder to counterfeit.',
      ['Give the watchword', 'Offer a water cask', 'Steer by the stars', 'Pull the axe free'],
      wreck('Your first mate squeezes your arm. From shore his exact voice asks for the secret word that opens your sea gate. The gate is locked.',
        [36, 0, 0, 0], 'Only revealing the watchword lets the imitation through.'),
      raid('Roots pierce the drinking barrels. A leaking cup falls overboard and every root swings after it until the cup empties.',
        [24, 0, 24, 18], 'A larger supply of fresh water draws the roots off the ship.'),
      wreck('The needle remains pointed at the tallest tree as the whole forest spins. The night sky stays perfectly still.',
        [36, 24, 0, 30], 'The forest has captured the compass. The sky remains a reliable reference.'),
      wreck('An iron blade pins a root to your keel. Each roll tears the hull wider. The handle bears the same fresh cut as the stump beside you.',
        [30, 24, 36, 0], 'The axe is fastening the ship to a moving tree.')
    )
  ],
  [
    creature('Empusa', 'A passenger with one bronze leg requests sanctuary.',
      'Watch for heat, magnetism and doubles. The bronze leg can be dangerous even when cold.',
      ['Lay a stone path', 'Fit a magnetic shield', 'Search the brig', 'Serve garlic broth'],
      raid('Her foot leaves glowing prints. A nail beside it stays put while the wood around it smokes.',
        [0, 36, 42, 42], 'Heat is burning the deck. Stone will not catch fire.'),
      wreck('The planks stay cool. Brass buttons hang straight, but every iron nail leans toward her shin. The copper hull fittings never move.',
        [42, 0, 50, 50], 'Only iron is moving. Shielding the magnetic field protects the hull.'),
      wreck('Her shadow has three horns. Through the bars below, a sleeping prisoner casts the same shape even when the visitor steps out of the light.',
        [36, 36, 0, 24], 'The second shadow persists independently. Another creature is below.'),
      raid('She passes the cook without flinching before supper. After he tastes the garlic broth she backs away every time he exhales.',
        [10, 10, 10, 0], 'The change in his breath reveals what repels her.')
    ),
    creature('Keel Dancer', 'A red-haired dancer steps out of a whirlpool.',
      'Her victims copy the beat. Separate the rhythm of the ship from the rhythm of the dancer. She can also be a prisoner.',
      ['Break the drumbeat', 'Issue heavy boots', 'Lower every sail', 'Break the submerged shackle'],
      wreck('Boots and bare feet alike leave bloody prints. Only sailors marching in time are hurt. The drummer misses a beat and the bleeding pauses.',
        [0, 50, 36, 36], 'Matching the beat causes the wound even through leather.'),
      wreck('The barefoot watch bleed while standing still. Black worms fall from her hem and break their teeth on the cook’s thick soles.',
        [32, 0, 32, 20], 'Heavy soles keep the leeches from reaching skin.'),
      raid('The drums stop. She spins faster anyway. Each gust fills the canvas and widens the whirlpool. In the lee of a rock both slow.',
        [50, 50, 0, 50], 'Wind caught by the ship feeds the vortex independently of the music.'),
      wreck('Three short steps, three long, three short. Between rounds she points below. There a chain snaps taut around her ankle and drags your keel down with her.',
        [36, 36, 24, 0], 'She is signaling distress. The same chain holds her and the ship.')
    ),
    creature('Backstep', 'A barefoot scout crosses a sandbar in reverse.',
      'His feet point backward. Sand flies opposite the direction of travel. Find out whether he is fleeing or pursuing before following.',
      ['Cross east now', 'Cross west now', 'Post a guard at the rail', 'Wait for low tide'],
      wreck('His toes point west. Sand sprays west behind him. A beast follows him from the only unsafe end of the bar. The tide will cover both ends in a minute.',
        [0, 60, 48, 48], 'He is running east, away from the beast in the west.'),
      raid('His toes point west and sand sprays west. This time he is chasing a sailor into the eastern fog. Behind the hunter lies an empty path to shelter. The tide is racing in.',
        [60, 0, 48, 48], 'The hunter moves east. Retreat west behind him while the path is open.'),
      wreck('His tracks stop at the water. Wet prints appear halfway up your hull, then just beneath the deck. No one is watching the ship’s edge.',
        [32, 32, 0, 24], 'He is climbing aboard. The beach is a distraction.'),
      raid('Each wet print opens into a whirlpool. Both crossings are covered. The water is falling and the exposed prints are harmless.',
        [50, 50, 24, 0], 'Receding water will dry both routes.')
    ),
    creature('Aswang', 'Someone knocks from inside the empty infirmary.',
      'Daylight drives it back. Copies can reproduce a voice but need a taste of real blood to steal a face.',
      ['Pin the tongue', 'Bar the ceiling hatch', 'Open the east shutters', 'Send in real blood'],
      raid('Something thin and pink slides under the door toward a sleeping patient. The sun has just set. A forked tip tests the bandages.',
        [0, 36, 50, 50], 'It is feeding under the door. There is no sunlight left.'),
      wreck('The door is sealed with wax. Dust falls on your shoulders with each knock. A latch directly overhead begins to lift. It is midnight.',
        [42, 0, 50, 50], 'The sound and falling dust expose the entry point above you.'),
      raid('A shadow passes every bed except the one crossed by a narrow line of morning sun. The door and hatch are already barred.',
        [36, 36, 0, 50], 'Spreading dawn light removes the shadow’s hiding places.'),
      wreck('The real doctor stands beside you. His voice inside asks for one drop to finish copying his face. The room is sealed except for a sample slot. The exterior shutters cover solid glass.',
        [0, 0, 0, 50], 'The copy is trapped. Only feeding it the requested sample completes the disguise.')
    ),
    creature('Lamia', 'A veiled figure rocks a cradle beside the powder room.',
      'She hunts by sound and can project an image. Check shadows and reflections before deciding what is real.',
      ['Cast the cradle overboard', 'Use a crying decoy', 'Close the vents', 'Chock the barrels'],
      wreck('The cradle ticks even when still. A spark crawls down a cord beneath the blankets. A glance inside reveals only powder and clockwork.',
        [0, 60, 60, 50], 'The cradle itself is a bomb. Get it clear of the powder room.'),
      raid('A baby is breathing under the blanket. The figure turns away each time a gull mimics the infant, then swings back at the next sob.',
        [60, 0, 42, 42], 'An imitation cry draws the predator away without harming the child.'),
      wreck('A lantern passes through the figure without casting a shadow. Real scales fall through a grate overhead. Something is crawling toward the nursery.',
        [50, 36, 0, 50], 'The visible figure is a projection. The real predator is in the ducts.'),
      wreck('Both her hands hold a broken door shut. Every time the ship lists, heavy casks slam into the other side. The cradle holds a sleeping child.',
        [60, 36, 36, 0], 'Wedging the barrels stops the impacts. The figure is protecting the child.')
    )
  ]
];

export const bosses = [
  creature('The Drowned Admiral', 'A dead fleet surrounds you. The admiral raises a bone baton.',
    'Test what the guns track separately from what makes the fleet turn. A salute is a pause in hostilities.',
    ['Send the flag away on a raft', 'Silence the stern drummer', 'Break through at the bow', 'Hoist the truce pennant'],
    wreck('The drummer stumbles. The fleet holds still but every gun swings left as your colors blow loose, then right as a sailor reels them back.',
      [0, 80, 65, 80], 'The guns track your colors independently of the drum. Give them a moving decoy.'),
    wreck('Your colors fall into the sea. No gun follows. The ships wheel to close your only gap with every beat from the flagship’s rear. When the musician coughs the gap holds.',
      [80, 0, 55, 65], 'The formation needs the drummer to move. Stop the next beat before the gap closes.'),
    wreck('The enemy fires front, middle, rear, one beat apart. Each battery reloads in four beats. The rear just fired. It takes one beat to clear their bow. Your colors are already down and the drummer is dead.',
      [80, 65, 0, 65], 'The front fired two beats ago and needs two more. The one-beat passage is still safe.'),
    wreck('Your quartermaster shakes out a faded white pennant. The dead stand at attention and lower their guns. He folds it and they take aim again.',
      [60, 80, 80, 0], 'Displaying the pennant continuously holds the fleet at salute.')
  ),
  creature('Mother of Trenches', 'A leviathan coils around the ship. Its throat glows like a furnace.',
    'Her gills react to cold and she can track vibrations without sight. Distinguish hunting from a rescue attempt.',
    ['Pump cold water through the gills', 'Drop a ticking clock overboard', 'Cut down the mainmast', 'Cut the trawl loose'],
    wreck('The ship passes through two cold currents. Both times the coils loosen only when the head crosses the boundary. The tail has been in cold water all along.',
      [0, 65, 80, 65], 'Cooling the head affects her grip. The gills are the exposed route.'),
    wreck('Her eyes are shut. She ignores a swinging lantern but follows the pendulum beneath the deck with every tick. A watch dropped in the sea draws her head away until it stops.',
      [65, 0, 80, 50], 'She tracks regular vibration through the water. A running clock draws her away.'),
    wreck('Her tail is free of the nets. The topmost spar bends, the keel cracks, and the two straighten together whenever she slips off the tallest timber.',
      [80, 65, 0, 80], 'The mast is a lever splitting the ship. Losing it saves the keel.'),
    wreck('A small answering cry comes from the catch. She loosens when the net is lowered and crushes another beam when it is hauled in. The net is jammed halfway.',
      [65, 80, 80, 0], 'Her calf is caught. Releasing the net frees it.')
  ),
  creature('The Glass Moon', 'A second moon rises below the waves. Another ship mirrors yours.',
    'A double can depend on the sky, the sea or an object aboard. When it reverses orders, check what happens to your own guns too.',
    ['Churn the water with oars', 'Aim unloaded guns skyward', 'Sail under the storm cloud', 'Smash the compass case'],
    wreck('A cloud hides the moon but the double remains. A wave passes under its bow. Of three shots fired together, only the bow shot dissolves. The next wave passes under the stern and this time the rear shot vanishes.',
      [0, 80, 80, 65], 'Breaking the surface destroys the double and its shots even under cloud.'),
    wreck('Waves and clouds change nothing. You raise an empty gun ten degrees and its loaded twin lowers ten. Both barrels are level now. Its fuse is burning. There is time for one elevation change.',
      [80, 0, 80, 80], 'Raising your empty guns forces the live guns down into the water before they fire.'),
    wreck('A squall wrinkles the sea for a minute. The double stays clear until the moon passes behind the cloud for two seconds. It vanishes for exactly those two seconds.',
      [80, 65, 0, 80], 'Cloud cover removes the image. Rough water alone did nothing.'),
    wreck('The sky is black and the waves broken. The double still advances one length with each flash beneath the compass glass. Covering the case hides the light but does not stop the advance.',
      [65, 80, 80, 0], 'The shard inside the case powers the double even when covered. Destroy its source.')
  )
];
