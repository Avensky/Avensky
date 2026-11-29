// Dialogue-only RPG point model. No client XP grant or combat effects.
export const POINT_POOLS = {
  "attributes": {
    "label": "Attributes",
    "base": 1,
    "cap": 10,
    "start": 12,
    "perTen": 2,
    "thresholds": [
      3,
      6,
      9
    ],
    "items": [
      {
        "id": "strength",
        "label": "Strength",
        "description": "Physical confidence and effort",
        "lines": [
          "I don't mind doing the heavy lifting.",
          "A little leverage makes a big difference.",
          "Strength's useful. Knowing when to use it is better."
        ]
      },
      {
        "id": "endurance",
        "label": "Endurance",
        "description": "Stamina, patience and persistence",
        "lines": [
          "I could keep going for a while.",
          "Pace yourself. That's how you make it through a long day.",
          "Consistency beats burning yourself out in the first hour."
        ]
      },
      {
        "id": "dexterity",
        "label": "Dexterity",
        "description": "Precision and coordination",
        "lines": [
          "I like working with my hands.",
          "Small adjustments are usually better than big ones.",
          "Smooth and precise. Speed tends to follow."
        ]
      },
      {
        "id": "intellect",
        "label": "Intellect",
        "description": "Technical and thoughtful observations",
        "lines": [
          "I wonder how all of this works.",
          "The simplest explanation isn't always the right one.",
          "Understanding a system means knowing where your assumptions break down."
        ]
      },
      {
        "id": "perception",
        "label": "Perception",
        "description": "Attention to visible surroundings",
        "lines": [
          "It's nice to notice the little things.",
          "I like watching how the light changes in a room.",
          "The more you pay attention, the more ordinary places surprise you."
        ]
      },
      {
        "id": "charisma",
        "label": "Charisma",
        "description": "Social confidence and conversation",
        "lines": [
          "I could go for some company.",
          "A good conversation starts with listening.",
          "Sometimes the best thing you can do is make someone feel welcome."
        ]
      },
      {
        "id": "willpower",
        "label": "Willpower",
        "description": "Resolve and self-discipline",
        "lines": [
          "One thing at a time.",
          "Bad days don't have to change the plan.",
          "Discipline is what you fall back on when motivation disappears."
        ]
      },
      {
        "id": "luck",
        "label": "Luck",
        "description": "Humorous chance and superstition",
        "lines": [
          "Maybe today's my lucky day.",
          "I've got a good feeling about this.",
          "Luck is a funny thing. I prefer to be ready when it shows up."
        ]
      }
    ]
  },
  "traits": {
    "label": "Personality",
    "base": 0,
    "cap": 5,
    "start": 16,
    "perTen": 1,
    "thresholds": [
      3,
      5
    ],
    "items": [
      {
        "id": "commander",
        "label": "Commander",
        "description": "Leadership and confidence",
        "lines": [
          "Let's make a plan before we head out.",
          "A good leader knows when to listen."
        ]
      },
      {
        "id": "rebel",
        "label": "Rebel",
        "description": "Adventure and independence",
        "lines": [
          "I could use a change of scenery.",
          "The interesting roads never seem to be the easy ones."
        ]
      },
      {
        "id": "socialite",
        "label": "Socialite",
        "description": "Fashion and social expression",
        "lines": [
          "I wonder what everyone is wearing downtown tonight.",
          "Half the fun of getting dressed is deciding who you want to be today."
        ]
      },
      {
        "id": "guardian",
        "label": "Guardian",
        "description": "Care and loyalty",
        "lines": [
          "Hope everyone's having a good day.",
          "Being there for somebody matters more than saying the perfect thing."
        ]
      },
      {
        "id": "analyst",
        "label": "Analyst",
        "description": "Logic and observation",
        "lines": [
          "There's usually a reason things work the way they do.",
          "A confident guess is still a guess."
        ]
      },
      {
        "id": "joker",
        "label": "Joker",
        "description": "Humor and sarcasm",
        "lines": [
          "I should make a list of things I'm not procrastinating on. Tomorrow.",
          "My five-year plan has a surprisingly flexible definition of five years."
        ]
      },
      {
        "id": "lone_wolf",
        "label": "Lone Wolf",
        "description": "Reserve and independence",
        "lines": [
          "A little quiet is underrated.",
          "I like good company. I just don't need it every minute."
        ]
      },
      {
        "id": "dreamer",
        "label": "Dreamer",
        "description": "Imagination and curiosity",
        "lines": [
          "Imagine all the places we haven't seen yet.",
          "The city looks different when you stop thinking about where you need to go."
        ]
      }
    ]
  },
  "specialties": {
    "label": "Interests",
    "base": 0,
    "cap": 2,
    "start": 4,
    "perTen": 1,
    "thresholds": [
      2
    ],
    "items": [
      {
        "id": "automotive",
        "label": "Automotive",
        "description": "Cars and driving",
        "lines": [
          "A good chassis can make an ordinary engine feel exciting."
        ]
      },
      {
        "id": "fashion",
        "label": "Fashion",
        "description": "Fabric, fit and styling",
        "lines": [
          "A change in fabric can make the same silhouette feel completely different."
        ]
      },
      {
        "id": "engineering",
        "label": "Engineering",
        "description": "Systems and mechanics",
        "lines": [
          "A well-designed system makes the complicated parts feel simple."
        ]
      },
      {
        "id": "aviation",
        "label": "Aviation",
        "description": "Flight and aircraft",
        "lines": [
          "I've always liked the way aircraft balance lift and drag."
        ]
      },
      {
        "id": "tactics",
        "label": "Tactics",
        "description": "Coordination and planning",
        "lines": [
          "A good plan leaves room for the things you didn't anticipate."
        ]
      },
      {
        "id": "pop_culture",
        "label": "Pop culture",
        "description": "Entertainment and fictional celebrities",
        "lines": [
          "I wonder what Luma Vex's next album will sound like."
        ]
      },
      {
        "id": "history",
        "label": "History",
        "description": "City stories and history",
        "lines": [
          "Old photographs can tell you a lot about a place."
        ]
      },
      {
        "id": "philosophy",
        "label": "Philosophy",
        "description": "Ideas and reflection",
        "lines": [
          "I wonder how many of our preferences are really just habits."
        ]
      },
      {
        "id": "music",
        "label": "Music",
        "description": "Genres and radio",
        "lines": [
          "A good bass line can carry an entire song."
        ]
      },
      {
        "id": "city_exploration",
        "label": "City explorer",
        "description": "Places and discovery",
        "lines": [
          "My favorite way to find a new spot is to take a different route home."
        ]
      }
    ]
  }
};
export function budget(pool,level=1) {
  const p=POINT_POOLS[pool];
  if (!p) throw new Error("Unknown point pool");
  const safe=Number.isSafeInteger(level)&&level>=1?level:1;
  return Math.min((p.cap-p.base)*p.items.length,p.start+Math.floor(safe/10)*p.perTen);
}
export function emptyBuild() {
  return Object.fromEntries(Object.entries(POINT_POOLS).map(([pool,p])=>[pool,Object.fromEntries(p.items.map(x=>[x.id,p.base]))]));
}
export function validateBuild(value,level=1) {
  if(!value||typeof value!=="object"||Array.isArray(value)) return null;
  const result=emptyBuild();
  for(const [pool,p] of Object.entries(POINT_POOLS)){
    const input=value[pool];
    if(!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).length!==p.items.length)return null;
    let used=0;
    for(const {id} of p.items){
      const rank=input[id];
      if(!Object.hasOwn(input,id)||!Number.isSafeInteger(rank)||rank<p.base||rank>p.cap)return null;
      result[pool][id]=rank;used+=rank-p.base;
    }
    if(used>budget(pool,level))return null;
  }
  return result;
}
export function pointsLeft(build,pool,level=1) {
  const p=POINT_POOLS[pool];
  return budget(pool,level)-p.items.reduce((sum,{id})=>sum+build[pool][id]-p.base,0);
}
export function adjustRank(build,pool,id,delta,level=1) {
  const valid=validateBuild(build,level),p=POINT_POOLS[pool];
  if(!valid||!p||!p.items.some(item=>item.id===id)||![-1,1].includes(delta))return build;
  const next=valid[pool][id]+delta;
  if(next<p.base||next>p.cap||(delta>0&&pointsLeft(valid,pool,level)<=0))return build;
  return {...valid,[pool]:{...valid[pool],[id]:next}};
}
export function eligibleRankLines(build) {
  return Object.entries(POINT_POOLS).flatMap(([pool,p])=>p.items.flatMap(item=>p.thresholds.flatMap((minimum,i)=>build[pool][item.id]>=minimum?[{pool,id:item.id,minimum,text:item.lines[i]}]:[])));
}
