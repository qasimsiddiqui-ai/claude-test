// Generated from shorts-remotion pakistan-astronaut.json by scripts/gen-example.ts, then kept by hand.
import type { NewsSpec } from "./schema";

export const newsExample: NewsSpec = {
  "specVersion": 1,
  "format": {
    "id": "news",
    "version": 1
  },
  "meta": {
    "title": "Pakistan's first astronaut",
    "fps": 30,
    "width": 1080,
    "height": 1920,
    "timing": {
      "wordsPerSecond": 2.8,
      "minLineSeconds": 1.2,
      "linePauseSeconds": 0.15,
      "endHoldSeconds": 1.6
    },
    "topicTag": "PAKISTAN IN SPACE",
    "topicFlag": "asset:flag-pakistan",
    "dateline": "NOV 2026",
    "theme": {
      "bg": "#040b1a",
      "deep": "#0c2240",
      "accent": "#3ee08f",
      "accent2": "#ffb547",
      "light": "#dce8ff"
    }
  },
  "scenes": [
    {
      "id": "s1",
      "type": "headline",
      "kicker": "Shenzhou-24",
      "flag": "asset:flag-pakistan",
      "title": "Pakistan's\n*first*\nastronaut",
      "illustration": "astronaut",
      "background": {
        "src": "asset:tiangong-station-render",
        "label": "Render: Tiangong space station",
        "focus": "50% 45%",
        "zoom": [
          1.05,
          1.16
        ]
      },
      "lines": [
        {
          "id": "s1l1",
          "text": "Pakistan just sent its *first* astronaut into orbit."
        }
      ]
    },
    {
      "id": "s2",
      "type": "profile",
      "kicker": "Who he is",
      "name": "Muhammad\nZeeshan\u00a0Ali",
      "role": "Pakistan's first astronaut",
      "flag": "asset:flag-pakistan",
      "note": "Illustration: no photo available",
      "facts": [
        {
          "label": "Age",
          "value": "40"
        },
        {
          "label": "Job",
          "value": "Pilot"
        },
        {
          "label": "Training",
          "value": "7 months, Beijing"
        }
      ],
      "lines": [
        {
          "id": "s2l1",
          "text": "Meet Muhammad\u00a0Zeeshan\u00a0Ali, a *40*-year-old pilot."
        }
      ]
    },
    {
      "id": "s3",
      "type": "timeline",
      "kicker": "Shenzhou-24",
      "title": "Launch day",
      "subtitle": "25 Nov 2026 · Beijing time",
      "illustration": "orbit",
      "image": {
        "src": "asset:long-march-2f-cutout",
        "treatment": "cutout",
        "label": "Render: Long March-2F"
      },
      "items": [
        {
          "when": "8:18 AM",
          "title": "Lift-off",
          "detail": "Long March-2F, Jiuquan, NW China"
        },
        {
          "when": "+3 H 38 MIN",
          "title": "Docked with Tiangong",
          "detail": "China Manned Space Agency"
        },
        {
          "when": "2:35 PM",
          "title": "Crew enters the station",
          "detail": "About six hours after launch"
        }
      ],
      "lines": [
        {
          "id": "s3l1",
          "text": "On 25\u00a0November he launched aboard *Shenzhou-24*,"
        },
        {
          "id": "s3l2",
          "text": "docking with Tiangong *3\u00a0hours\u00a038\u00a0minutes* later.",
          "cue": "item2"
        }
      ]
    },
    {
      "id": "s4",
      "type": "stat",
      "kicker": "A first for Tiangong",
      "value": "1st",
      "label": "foreign astronaut to board the Tiangong station",
      "background": {
        "src": "asset:tiangong-station-render",
        "treatment": "duotone",
        "label": "Render: Tiangong",
        "focus": "50% 52%",
        "zoom": [
          1.5,
          1.62
        ]
      },
      "peopleIcon": "helmet",
      "people": [
        {
          "name": "Tang Hongbo",
          "role": "Commander",
          "flag": "asset:flag-china"
        },
        {
          "name": "Wu Yi",
          "flag": "asset:flag-china"
        },
        {
          "name": "Zeeshan Ali",
          "role": "Payload specialist",
          "flag": "asset:flag-pakistan",
          "highlight": true
        }
      ],
      "lines": [
        {
          "id": "s4l1",
          "text": "He's the *first* foreign astronaut to board Tiangong."
        }
      ]
    },
    {
      "id": "s5",
      "type": "photo",
      "kicker": "On board",
      "title": "The experiments",
      "source": "According to SUPARCO",
      "image": {
        "src": "asset:wentian-lab-interior",
        "label": "Archive: Wentian lab, earlier crew",
        "focus": "50% 40%"
      },
      "items": [
        {
          "icon": "algae",
          "title": "Microalgae",
          "detail": "A possible food and oxygen source"
        },
        {
          "icon": "seed",
          "title": "Quinoa seeds",
          "detail": "How spaceflight affects them"
        }
      ],
      "lines": [
        {
          "id": "s5l1",
          "text": "SUPARCO says he'll grow *microalgae* in orbit,"
        },
        {
          "id": "s5l2",
          "text": "a possible food and oxygen source,"
        },
        {
          "id": "s5l3",
          "text": "and test how spaceflight affects *quinoa* seeds.",
          "cue": "item2"
        }
      ]
    },
    {
      "id": "s6",
      "type": "stat",
      "kicker": "Food in orbit",
      "value": "100+",
      "countUp": true,
      "icon": "dish",
      "label": "halal dishes on his menu",
      "source": "Source: CGTN",
      "illustration": "earth",
      "tags": [
        "Beef nihari",
        "Lamb korma"
      ],
      "lines": [
        {
          "id": "s6l1",
          "text": "China's CGTN says his\nhalal menu tops *100* dishes,"
        },
        {
          "id": "s6l2",
          "text": "including beef nihari and lamb korma."
        }
      ]
    },
    {
      "id": "s7",
      "type": "quote",
      "kicker": "Prime Minister",
      "quote": "Not just that of one astronaut but of *240\u00a0million* Pakistanis.",
      "who": "Shehbaz Sharif",
      "whoRole": "Prime Minister of Pakistan",
      "flag": "asset:flag-pakistan",
      "background": {
        "src": "asset:flag-pakistan",
        "focus": "75% 50%",
        "zoom": [
          1.6,
          1.75
        ]
      },
      "dots": {
        "count": 240,
        "label": "240 dots: one for every million Pakistanis"
      },
      "lines": [
        {
          "id": "s7l1",
          "text": "PM Shehbaz\u00a0Sharif said the journey was"
        },
        {
          "id": "s7l2",
          "text": "“not just that of one astronaut"
        },
        {
          "id": "s7l3",
          "text": "but of *240\u00a0million* Pakistanis.”"
        }
      ]
    },
    {
      "id": "s8",
      "type": "closing",
      "kicker": "What next",
      "question": "Would you\ntake that\n*seat?*",
      "background": {
        "src": "asset:shenzhou-13-launch-archive",
        "label": "Archive: Shenzhou-13 launch, 2021",
        "focus": "72% 40%",
        "zoom": [
          1.12,
          1.22
        ]
      },
      "facts": [
        {
          "label": "Expected stay",
          "value": "About a week"
        },
        {
          "label": "Mission emblem",
          "value": "Includes jasmine, Pakistan's national flower"
        }
      ],
      "credits": "Images via Wikimedia Commons: Shujianyang (Tiangong and Long March-2F renders, rocket cut out), CC BY-SA 4.0; China Manned Space Engineering Office, CC BY 4.0; ForrestXYC, edited by Ib, CC BY-SA 4.0. Flags: public domain.",
      "lines": [
        {
          "id": "s8l1",
          "text": "He's expected to stay about a *week*."
        },
        {
          "id": "s8l2",
          "text": "Would you take that seat? Tell us below."
        }
      ]
    }
  ]
};
