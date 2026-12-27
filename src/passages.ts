// Each entry names the field, gives a clue for play and tells the story after it.
export const passages = [
    {
        name: 'Caught in the Storm', lesson: 'One dog',
        hint: 'Send Ace to the heart over Shep by the haystack.',
        title: 'There’s Shep!', action: 'Follow Shep',
        passage: 'A wet nose pokes out of the hay. One sneeze, a flash of ginger fur and Shep is off again!'
    },
    {
        name: 'A Flash of Ginger', lesson: 'One dog',
        hint: 'If Shep moves, give Ace a new destination. He can turn mid-stride.',
        title: 'A break in the clouds', action: 'Find a way round',
        passage: 'The rain eases. Shep slips round the end of the hedge and gives a little yip. Your turn, Ace.'
    },
    {
        name: 'The Long Hedge', lesson: 'Finding a route',
        hint: 'Find the open end of the hedge. Send Ace there before aiming for Shep.',
        title: 'A nose for apples', action: 'Into the orchard',
        passage: 'Shep has picked up a scent. It leads through two rows of apple trees, all the way to the brook.'
    },
    {
        name: 'The Old Orchard', lesson: 'Finding a route',
        hint: 'Look for the opening at the end of each row. Turn again between the trees.',
        title: 'A tiny bleat', action: 'Help the lamb',
        passage: 'Shep trots ahead to find the others. Ace stays by the brook. A small, soggy lamb is looking for her pen.'
    },
    {
        name: 'By the Brook', lesson: 'One sheep',
        hint: 'Sheep move away from Ace. Keep sending him to the moving paw behind the lamb.',
        title: 'A long, cool drink', action: 'Cross the lane',
        passage: 'The lamb dips her nose in the trough. Across the lane, a second lamb calls back. His gate faces the other way.'
    },
    {
        name: 'Across the Lane', lesson: 'One sheep',
        hint: 'Give the lamb a wide berth. Bring Ace round to the far side, then follow behind.',
        title: 'Two damp noses', action: 'Follow the wall',
        passage: 'The lambs touch noses through the fence. Up the lane, another sheep has taken a wrong turn at the stone wall.'
    },
    {
        name: 'The Stone Wall', lesson: 'Turning a sheep',
        hint: 'Guide her along the wall. Once she clears the corner, bring Ace round to the side away from the pen.',
        title: 'Round the corner', action: 'Head uphill',
        passage: 'A tail flicks as the ewe settles in the grass. A little higher up the hill, the storm has rolled stones across the path.'
    },
    {
        name: 'The Switchback', lesson: 'Turning a sheep',
        hint: 'Swing wide around the rocks. Once she’s past them, circle again to turn her back towards the gate.',
        title: 'Two answering barks', action: 'Split up',
        passage: 'Shep comes racing back. From opposite ends of the field come two familiar barks. One deep. One very squeaky.'
    },
    {
        name: 'Two Distant Barks', lesson: 'Two dogs',
        hint: 'Leave one dog at each heart. Switch dogs before sending the second one.',
        title: 'A race to the ridge', action: 'Catch up',
        passage: 'Duke and Fido are safe! They race off to scout the two paths through Clover Field. Can Ace and Shep keep up?'
    },
    {
        name: 'Clover Field', lesson: 'Two dogs',
        hint: 'Each dog needs his own route round the rocks. Leave one at each heart.',
        title: 'Four tails wagging', action: 'Mind the gap',
        passage: 'Duke and Fido go ahead to check the pens. A ewe spots a hole in the fence just as Ace and Shep do.'
    },
    {
        name: 'The Open Gate', lesson: 'Guard and drive',
        hint: 'Leave one dog at the blue shield. Guide the ewe to the pen with the other.',
        title: 'A woolly escape artist', action: 'Round the bend',
        passage: 'The ewe gives the gap one last look, then gets stuck into the clover. Her neighbour is already eyeing up a shortcut.'
    },
    {
        name: 'The Shortcut', lesson: 'Guard and drive',
        hint: 'Keep the gap covered while the other dog changes sides at the bend.',
        title: 'Two sets of hoofprints', action: 'Gather the strays',
        passage: 'Two little trails cross the soft mud. One lamb has stopped for a snack and the other has wandered on without her.'
    },
    {
        name: 'Wait for Me', lesson: 'Flock behaviour',
        hint: 'Bring the stray close to the rest of the flock. Then guide them together.',
        title: 'Shoulder to shoulder', action: 'Take the lane',
        passage: 'The lambs press their damp fleeces together. Further down the lane, another little flock needs help round a bend.'
    },
    {
        name: 'Woolly Parade', lesson: 'Flock behaviour',
        hint: 'Gather the flock first. Walk round the outside of the group to turn it.',
        title: 'A pair of twitching ears', action: 'Go gently',
        passage: 'Shep bounds over to help Fido. A timid lamb takes one look at all that bouncing and backs away.'
    },
    {
        name: 'Soft Paws', lesson: 'Dog personalities',
        hint: 'Shep is quick and bouncy. Fido takes his time. Watch how the lamb reacts.',
        title: 'Slowly does it', action: 'Try the bend',
        passage: 'Fido gets a soft nuzzle for his trouble. Another shy lamb is hiding by the rocks.'
    },
    {
        name: 'The Shy Lamb', lesson: 'Dog personalities',
        hint: 'A nervous sheep needs a quiet approach, even when it’s time to turn.',
        title: 'Rain on the roof', action: 'Find dry ground',
        passage: 'It starts to rain again. Shep runs to warn Ace, but the brook has spilled right across the path between them.'
    },
    {
        name: 'The Rising Brook', lesson: 'Floodwater',
        hint: 'The water is too deep to cross. Look for a dry way round the bank.',
        title: 'High and dry', action: 'Along the bank',
        passage: 'The shower passes. Ace shakes himself dry just in time to hear a bleat from the far side of the flooded meadow.'
    },
    {
        name: 'The Flood Meadow', lesson: 'Floodwater',
        hint: 'Guide the sheep along the dry bank. Leave room for the dog to turn, too.',
        title: 'Two rails down', action: 'Call in Duke',
        passage: 'The water has carried off two fence rails. Duke comes to help Ace and Shep keep the next ewe out of trouble.'
    },
    {
        name: 'Two Gaps', lesson: 'The whole pack',
        hint: 'Count the gaps. Leave a dog at each one and keep one free to herd.',
        title: 'One more pair of paws', action: 'Bring in Fido',
        passage: 'Fido arrives with half a fence post in his mouth. Beyond the bend, a different stretch of fence needs watching.'
    },
    {
        name: 'Changing Watch', lesson: 'The whole pack',
        hint: 'As the sheep turns, look for a new escape route. Move the guard who is free.',
        title: 'The last hill', action: 'Listen closely',
        passage: 'The farmhouse chimney is in sight. Three fields to go. In the first, a nervous little flock has drifted apart.'
    },
    {
        name: 'The Quiet Fold', lesson: 'The last hill',
        hint: 'The strays want to be together, but a bouncing dog frightens them.',
        title: 'A little courage', action: 'Check the ford',
        passage: 'Once they’re together, the lambs walk home cheek to cheek. At the ford, the water has washed a hole in the fence.'
    },
    {
        name: 'The Broken Ford', lesson: 'The last hill',
        hint: 'The gap is on the far bank. Who can reach it without crossing the water?',
        title: 'One field from home', action: 'Bring them in',
        passage: 'A warm light comes on in the kitchen. In the last field the flock is scattered, and the fence is down in several places.'
    },
    {
        name: 'The Last Pasture', lesson: 'The last hill',
        hint: 'Watch the strays and the fence. Which gap will matter after the turn?',
        title: 'One ear open', action: 'Take the night watch',
        passage: 'The dogs settle by the fire. Then Ace hears a rustle outside. A coyote has followed a lamb down from the hill.'
    },
    {
        name: 'A Rustle in the Grass', lesson: 'Night Watch',
        hint: 'Send Ace near the coyote to hold it back. Use Shep to guide the lamb home.',
        title: 'A nose in the dark', action: 'Follow the howl',
        passage: 'The coyote sits down to watch the stars. Across the brook a long howl sends Duke bounding out to join the others.'
    },
    {
        name: 'Moonlit Brook', lesson: 'Night Watch',
        hint: 'Keep two dogs near the wolf. Guide the ewe along the dry bank with the third.',
        title: 'A sticky paw print', action: 'Fetch Fido',
        passage: 'The wolf turns its ears towards the woods. Fido has found a trail of honey leading from the old hive towards two little lambs.'
    },
    {
        name: 'The Honey Tree', lesson: 'Night Watch',
        hint: 'Keep three dogs near the bear. Leave the fourth free to guide both lambs into the pen.',
        title: 'Two little voices', action: 'Meet the lambs',
        passage: 'The bear ambles off in search of honey. At first light, a black lamb and a white one peek through the same hole in the hedge. Their mums are calling from either side of a fence.'
    },
    {
        name: 'Chalk and Coal', lesson: 'Two flocks',
        hint: 'Two gates, one pen. Guide the white lamb to the white sign, then the black lamb to the black sign.',
        title: 'A kiss through the rails', action: 'Follow the bleats',
        passage: 'Each little nose finds its mum. Across the lane, two more friends are sticking together like burrs on a tail.'
    },
    {
        name: 'Between Friends', lesson: 'Two flocks',
        hint: 'Run between the pair. Circle back to guide one sheep at a time around the rock.',
        title: 'A breakfast bell', action: 'Wake Shep',
        passage: 'The old bell rings. Two flocks hurry to breakfast, jostling for a place beside the water. Ace needs a paw keeping them apart.'
    },
    {
        name: 'The Breakfast Bell', lesson: 'Two flocks',
        hint: 'Send Ace between the pair to the shield. Guide the white pair through the top gate and the black pair through the side.',
        title: 'Home at last', action: 'Play again',
        passage: 'Four woolly noses dip into the troughs. Ace, Shep, Duke and Fido curl up by the fire. When the rain starts again, nobody stirs.'
    }
];
