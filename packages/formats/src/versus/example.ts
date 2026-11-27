// Generated from shorts-remotion rdr2-vs-witcher3.json by scripts/gen-example.ts, then kept by hand.
import type { VersusSpec } from "./schema";

export const versusExample: VersusSpec = {
  "specVersion": 1,
  "format": {
    "id": "versus",
    "version": 1
  },
  "meta": {
    "title": "Red Dead Redemption 2 vs The Witcher 3",
    "fps": 30,
    "width": 1080,
    "height": 1920,
    "timing": {
      "wordsPerSecond": 2.8,
      "minLineSeconds": 0.95,
      "linePauseSeconds": 0.15,
      "endHoldSeconds": 1.3
    },
    "background": "#0d0b0a",
    "subtitleHighlight": "#ffd54a",
    "sides": {
      "a": {
        "name": "Red Dead Redemption 2",
        "short": "Red Dead 2",
        "tag": "RDR2",
        "studio": "Rockstar Games",
        "year": 2018,
        "font": "slab",
        "motif": "sunMesa",
        "colors": {
          "primary": "#c8372d",
          "secondary": "#f0dcb8",
          "deep": "#3a0f0b"
        }
      },
      "b": {
        "name": "The Witcher 3: Wild Hunt",
        "short": "Witcher 3",
        "tag": "TW3",
        "studio": "CD Projekt Red",
        "year": 2015,
        "font": "serif",
        "motif": "moonPines",
        "colors": {
          "primary": "#8fb3c9",
          "secondary": "#e6eef3",
          "deep": "#0f1d27"
        }
      }
    }
  },
  "scenes": [
    {
      "id": "s1",
      "type": "hook",
      "kicker": "4 rounds / 1 winner",
      "lines": [
        {
          "id": "s1l1",
          "text": "Red Dead 2 or Witcher 3?"
        },
        {
          "id": "s1l2",
          "text": "Four rounds, one winner."
        }
      ]
    },
    {
      "id": "s2",
      "type": "intro",
      "lines": [
        {
          "id": "s2l1",
          "text": "Rockstar, 2018. CD\u00a0Projekt\u00a0Red, 2015."
        }
      ]
    },
    {
      "id": "s3",
      "type": "round",
      "title": "Story",
      "icon": "book",
      "winner": "a",
      "a": {
        "detail": "Arthur Morgan, 1899"
      },
      "b": {
        "detail": "Geralt's hunt for Ciri"
      },
      "lines": [
        {
          "id": "s3l1",
          "text": "Round one: story."
        },
        {
          "id": "s3l2",
          "text": "Arthur's fall beats Geralt's hunt for Ciri."
        },
        {
          "id": "s3l3",
          "text": "Point, Red Dead."
        }
      ]
    },
    {
      "id": "s4",
      "type": "round",
      "title": "Open world",
      "icon": "compass",
      "winner": "a",
      "a": {
        "detail": "The American frontier"
      },
      "b": {
        "detail": "Velen, Novigrad, Skellige"
      },
      "lines": [
        {
          "id": "s4l1",
          "text": "Round two: open world."
        },
        {
          "id": "s4l2",
          "text": "Velen is gorgeous. Red Dead's frontier feels alive."
        },
        {
          "id": "s4l3",
          "text": "Point, Red Dead."
        }
      ]
    },
    {
      "id": "s5",
      "type": "round",
      "title": "Combat",
      "icon": "swords",
      "winner": "b",
      "a": {
        "detail": "Dead Eye gunfights"
      },
      "b": {
        "detail": "Swords, Signs, oils, bombs"
      },
      "lines": [
        {
          "id": "s5l1",
          "text": "Round three: combat."
        },
        {
          "id": "s5l2",
          "text": "Geralt's swords, Signs and oils beat Dead Eye."
        },
        {
          "id": "s5l3",
          "text": "Point, Witcher."
        }
      ]
    },
    {
      "id": "s6",
      "type": "round",
      "title": "Side quests",
      "icon": "scroll",
      "winner": "b",
      "a": {
        "detail": "Stranger missions"
      },
      "b": {
        "detail": "Monster contracts"
      },
      "lines": [
        {
          "id": "s6l1",
          "text": "Round four: side quests."
        },
        {
          "id": "s6l2",
          "text": "Witcher's monster contracts play like short stories."
        },
        {
          "id": "s6l3",
          "text": "Point, Witcher."
        }
      ]
    },
    {
      "id": "s7",
      "type": "verdict",
      "winner": "b",
      "tiebreaker": {
        "title": "Expansions",
        "items": [
          "Hearts of Stone",
          "Blood and Wine"
        ]
      },
      "headline": "takes it",
      "lines": [
        {
          "id": "s7l1",
          "text": "Two rounds each."
        },
        {
          "id": "s7l2",
          "text": "Tiebreaker: expansions."
        },
        {
          "id": "s7l3",
          "text": "Hearts of Stone and Blood and Wine."
        },
        {
          "id": "s7l4",
          "text": "Witcher 3 takes it, by a hair."
        }
      ]
    },
    {
      "id": "s8",
      "type": "cta",
      "prompt": "Comment the round",
      "lines": [
        {
          "id": "s8l1",
          "text": "Which round did I get wrong?"
        }
      ]
    }
  ]
};
