// A little lore for every brainrot, shown when you tap one you've caught in the collection book: a short,
// silly story and the thing it likes most.

export interface Lore {
  story: string;
  likes: string;
}

export const LORE: Record<string, Lore> = {
  // Common
  'Cannolini Cannonino': {
    story:
      'A cannoli who wanted to fly so badly it swallowed a cannon. Now it fires cream filling at anyone who calls it "just a pastry". It considers itself the founder of this whole town.',
    likes: 'Being launched. Again. And again.',
  },
  'Tostino Tortorino': {
    story:
      'Half toaster, half turtle dove, all crunch. It coos softly until the bread is ready, then pops so hard it once launched a slice into the Cloud Kingdom. Nobody has seen that toast since.',
    likes: 'Bread, butter, and dramatic pop-ups',
  },
  'Biscottino Bassotto': {
    story:
      'A long sausage dog made of a long biscuit. It is extremely good at dunking itself in milk and extremely bad at getting out again. It is soggy about 60% of the time and proud of it.',
    likes: 'Dunking, tummy rubs, being a whole snack',
  },
  // Uncommon
  'Lampadino Lumachino': {
    story:
      'A snail with a light bulb for a shell. It moves at three centimetres an hour but always lights the way. Every bright idea in town was secretly its idea; it just took a while to arrive.',
    likes: 'Night walks and saving electricity',
  },
  'Spazzolino Struzzo': {
    story:
      'An ostrich with a toothbrush head who buries itself in the sand whenever anyone skips brushing. It has polished every tooth in town, including some that belonged to a very surprised crocodile.',
    likes: 'Minty fresh breath. Yours.',
  },
  'Ombrellino Orsetto': {
    story:
      'A tiny bear who opens its umbrella the moment a cloud looks at it funny. It has never once been rained on, and it will tell you about this. It shares the umbrella with anyone who asks nicely.',
    likes: 'Puddles (to look at, never to step in)',
  },
  // Rare
  'Ginnasta Gelatina': {
    story:
      'A jelly gymnast who scores a perfect 10 on wobbling. Its backflips are legendary, mostly because it never stops wobbling after landing. Judges have asked it to hold still. It cannot.',
    likes: 'Trampolines, cartwheels, being served chilled',
  },
  'Ventilatore Tartarughino': {
    story:
      'A turtle with a desk fan on its back. It is very slow, but everything behind it is very windy. On hot days the whole town follows it around in a long, cool, happy line.',
    likes: 'Summer, naps in the breeze, maximum speed setting',
  },
  'Bollitore Bradipo': {
    story:
      'A sloth who is also a kettle. It takes 45 minutes to boil, then whistles so loudly that it wakes itself up, gets startled, and goes back to sleep. The tea is always perfect, though.',
    likes: 'Tea time, every time',
  },
  // Epic
  'Pizzarotto Pellicano': {
    story:
      'A pelican who delivers pizza in its beak, guaranteed hot or your gems back. It has never missed a delivery, though it has eaten a few. "Quality control," it says, with cheese on its face.',
    likes: 'Extra cheese and fast flights',
  },
  'Ninja Macchiatino': {
    story:
      'A coffee ninja so quick that you only notice it after you feel suddenly wide awake. It moves silently through the night, leaving tiny cups of espresso on doorsteps. Its true identity: still unknown.',
    likes: 'Shadows, foam art, never sleeping',
  },
  'Trombetta Tucano': {
    story:
      'A toucan whose beak is a trumpet. Every morning at sunrise it plays a fanfare for the town, whether the town wants one or not. It knows one song. It plays it beautifully.',
    likes: 'Big entrances and loud applause',
  },
  // Legendary
  'Elicottero Ippopotamo': {
    story:
      'A hippo with helicopter blades, which scientists say should not work. It flies anyway, mainly because nobody has dared to tell it. It gives free rides, but the landings are very, very bouncy.',
    likes: 'Mud baths at 300 metres up',
  },
  'Frigorifero Fenicottero': {
    story:
      'A flamingo standing on one leg, with a whole fridge for a body. It keeps everyone\'s snacks perfectly cold and judges you silently every time you open it at midnight. It is always pink. It is always chill.',
    likes: 'Ice cubes, lemonade, standing on one leg',
  },
  'Lavatrice Leone': {
    story:
      'The king of the laundromat. This lion\'s mane spins at 1400 RPM and its roar is the spin cycle. It has washed every sock in the kingdom, and it knows exactly where the missing ones went. It will not tell.',
    likes: 'Fresh laundry and folding things',
  },
  // Mythic
  'Razzo Rinoceronte': {
    story:
      'A rhino strapped to a rocket, or a rocket strapped to a rhino, depending on who you ask. It charges straight up instead of straight ahead and has punched three holes in the clouds that are still there.',
    likes: 'Countdowns, especially the last number',
  },
  'Satellito Gattino': {
    story:
      'A kitten in orbit, beaming down the world\'s best cat videos. It knocks small asteroids off the edge of space just to watch them fall. Every night it purrs on a frequency only dreams can hear.',
    likes: 'Boxes, lasers, the occasional comet',
  },
  'Astronauta Assolotto': {
    story:
      'An axolotl astronaut who swam so high it accidentally reached space, then decided to stay. It is always smiling, partly because it is happy and partly because its helmet is stuck. It has planted a flag on 14 clouds.',
    likes: 'Zero gravity and pink things',
  },
  // Celestial
  'Galattico Gufo': {
    story:
      'An owl as old as the stars, who stays up all night because the night is where it lives. It is said to know the answer to every question in the universe, but it only ever answers "hoo".',
    likes: 'Stargazing, riddles, very late nights',
  },
  'Pianeta Pinguino': {
    story:
      'A penguin so round it became a small planet, with its own moon and its own weather (always snowy). Tiny penguins live on it and wave at passing rockets. Gravity there is very waddly.',
    likes: 'Ice skating around the sun',
  },
  'Nebulosa Medusa': {
    story:
      'A jellyfish made of a whole nebula, drifting between galaxies and glowing in every colour at once. Brand-new stars are born in its tentacles. It does not sting. It sparkles.',
    likes: 'Floating, glowing, making stars',
  },
};
