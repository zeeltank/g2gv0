/**
 * THE FAKE SERVER'S ANSWERS FOR THE RANKING SCREEN (Talent interviewer programme, wave 4, slice S7a), copied VERBATIM from the S7a builder's report (w4-reports/S7A_report.md, section 5: the
 * exact JSON the two routes answered in a test with three candidates, Anna, Bella and Dev). Nothing in the four objects below was changed or invented: a test that needs another shape
 * makes a copy and changes it, so the original stays the one the server really sent.
 *
 *   RANKING_JSON   GET /api/talent/assessment/ranking?job_id=1     three candidates: Anna and Bella tied at rank 1 (93.33), Dev not ranked (a test still to do)
 *   COMPARE_JSON   GET /api/talent/assessment/compare?ids=3,1,2    the same three, best rank first, with the competencies and the interviews as counts
 *   EMPTY_JSON     GET /api/talent/assessment/ranking?job_id=3     a posting nobody sat a test for: the plan and no rows
 *   ERRORS_JSON    the two refusals worth seeing (one id: 422; a missing id: 404)
 *
 * Imported only by tests.
 */

export const RANKING_JSON = {
  "status": 1,
  "data": {
    "job": {
      "id": 1,
      "title": "Accountant",
      "jobrole_id": 101
    },
    "tests": [
      {
        "round_no": 1,
        "name": "Aptitude",
        "weight": 1,
        "pass_percent": 60,
        "in_plan": true
      },
      {
        "round_no": 2,
        "name": "Reasoning",
        "weight": 2,
        "pass_percent": 60,
        "in_plan": true
      }
    ],
    "rows": [
      {
        "application_id": 1,
        "candidate": "Anna Aardvark",
        "status": "Assessment",
        "stage": "Assessment",
        "rank": 1,
        "tied": true,
        "composite": {
          "percent": 93.33,
          "complete": true,
          "parts": [
            {
              "round_no": 1,
              "name": "Aptitude",
              "percent": 80,
              "weight": 1
            },
            {
              "round_no": 2,
              "name": "Reasoning",
              "percent": 100,
              "weight": 2
            }
          ],
          "missing": [],
          "formula": "(Aptitude 80% x 1 + Reasoning 100% x 2) / 3 = 93.3%"
        },
        "rounds": [
          {
            "round_no": 1,
            "name": "Aptitude",
            "state": "graded",
            "band": "strong",
            "qualified": true,
            "percent": 80,
            "pass_percent": 60,
            "weight": 1,
            "attempt_no": 1
          },
          {
            "round_no": 2,
            "name": "Reasoning",
            "state": "graded",
            "band": "strong",
            "qualified": true,
            "percent": 100,
            "pass_percent": 60,
            "weight": 2,
            "attempt_no": 1
          }
        ],
        "verdict": {
          "value": null,
          "label": "No decision yet"
        }
      },
      {
        "application_id": 2,
        "candidate": "Bella Bishop",
        "status": "Assessment",
        "stage": "Assessment",
        "rank": 1,
        "tied": true,
        "composite": {
          "percent": 93.33,
          "complete": true,
          "parts": [
            {
              "round_no": 1,
              "name": "Aptitude",
              "percent": 100,
              "weight": 1
            },
            {
              "round_no": 2,
              "name": "Reasoning",
              "percent": 90,
              "weight": 2
            }
          ],
          "missing": [],
          "formula": "(Aptitude 100% x 1 + Reasoning 90% x 2) / 3 = 93.3%"
        },
        "rounds": [
          {
            "round_no": 1,
            "name": "Aptitude",
            "state": "graded",
            "band": "strong",
            "qualified": true,
            "percent": 100,
            "pass_percent": 60,
            "weight": 1,
            "attempt_no": 1
          },
          {
            "round_no": 2,
            "name": "Reasoning",
            "state": "graded",
            "band": "strong",
            "qualified": true,
            "percent": 90,
            "pass_percent": 60,
            "weight": 2,
            "attempt_no": 1
          }
        ],
        "verdict": {
          "value": "hold",
          "label": "Hold"
        }
      },
      {
        "application_id": 3,
        "candidate": "Dev Dutta",
        "status": "Assessment",
        "stage": "Assessment",
        "rank": null,
        "tied": false,
        "composite": {
          "percent": 95,
          "complete": false,
          "parts": [
            {
              "round_no": 1,
              "name": "Aptitude",
              "percent": 95,
              "weight": 1
            }
          ],
          "missing": [
            {
              "round_no": 2,
              "name": "Reasoning",
              "reason": "in_progress"
            }
          ],
          "formula": "(Aptitude 95% x 1) / 1 = 95%"
        },
        "rounds": [
          {
            "round_no": 1,
            "name": "Aptitude",
            "state": "graded",
            "band": "strong",
            "qualified": true,
            "percent": 95,
            "pass_percent": 60,
            "weight": 1,
            "attempt_no": 1
          },
          {
            "round_no": 2,
            "name": "Reasoning",
            "state": "invited",
            "band": "pending",
            "qualified": null,
            "percent": null,
            "pass_percent": 60,
            "weight": 2,
            "attempt_no": 1
          }
        ],
        "verdict": {
          "value": null,
          "label": "No decision yet"
        }
      }
    ],
    "summary": {
      "candidates": 3,
      "ranked": 2,
      "not_ranked": 1
    },
    "total": 3,
    "limit": 500,
    "truncated": false
  }
}

export const COMPARE_JSON = {
  "status": 1,
  "data": {
    "job": {
      "id": 1,
      "title": "Accountant",
      "jobrole_id": 101
    },
    "tests": [
      {
        "round_no": 1,
        "name": "Aptitude",
        "weight": 1,
        "pass_percent": 60,
        "in_plan": true
      },
      {
        "round_no": 2,
        "name": "Reasoning",
        "weight": 2,
        "pass_percent": 60,
        "in_plan": true
      }
    ],
    "candidates": [
      {
        "application_id": 1,
        "candidate": "Anna Aardvark",
        "status": "Assessment",
        "stage": "Assessment",
        "rank": 1,
        "tied": true,
        "composite": {
          "percent": 93.33,
          "complete": true,
          "parts": [
            {
              "round_no": 1,
              "name": "Aptitude",
              "percent": 80,
              "weight": 1
            },
            {
              "round_no": 2,
              "name": "Reasoning",
              "percent": 100,
              "weight": 2
            }
          ],
          "missing": [],
          "formula": "(Aptitude 80% x 1 + Reasoning 100% x 2) / 3 = 93.3%"
        },
        "rounds": [
          {
            "round_no": 1,
            "name": "Aptitude",
            "state": "graded",
            "band": "strong",
            "qualified": true,
            "percent": 80,
            "pass_percent": 60,
            "weight": 1,
            "attempt_no": 1
          },
          {
            "round_no": 2,
            "name": "Reasoning",
            "state": "graded",
            "band": "strong",
            "qualified": true,
            "percent": 100,
            "pass_percent": 60,
            "weight": 2,
            "attempt_no": 1
          }
        ],
        "verdict": {
          "value": null,
          "label": "No decision yet"
        },
        "competencies": [
          {
            "competency_id": 501,
            "name": "General Ledger",
            "required_level": 4,
            "level": 4,
            "gap": 0,
            "mandatory": true
          },
          {
            "competency_id": 502,
            "name": "Financial Reporting",
            "required_level": 3,
            "level": 3,
            "gap": 0,
            "mandatory": false
          }
        ],
        "interviews": {
          "count": 2,
          "scorecards_in": 3,
          "recommendations": {
            "strong_yes": 1,
            "yes": 1,
            "no": 1,
            "strong_no": 0
          }
        }
      },
      {
        "application_id": 2,
        "candidate": "Bella Bishop",
        "status": "Assessment",
        "stage": "Assessment",
        "rank": 1,
        "tied": true,
        "composite": {
          "percent": 93.33,
          "complete": true,
          "parts": [
            {
              "round_no": 1,
              "name": "Aptitude",
              "percent": 100,
              "weight": 1
            },
            {
              "round_no": 2,
              "name": "Reasoning",
              "percent": 90,
              "weight": 2
            }
          ],
          "missing": [],
          "formula": "(Aptitude 100% x 1 + Reasoning 90% x 2) / 3 = 93.3%"
        },
        "rounds": [
          {
            "round_no": 1,
            "name": "Aptitude",
            "state": "graded",
            "band": "strong",
            "qualified": true,
            "percent": 100,
            "pass_percent": 60,
            "weight": 1,
            "attempt_no": 1
          },
          {
            "round_no": 2,
            "name": "Reasoning",
            "state": "graded",
            "band": "strong",
            "qualified": true,
            "percent": 90,
            "pass_percent": 60,
            "weight": 2,
            "attempt_no": 1
          }
        ],
        "verdict": {
          "value": "hold",
          "label": "Hold"
        },
        "competencies": [
          {
            "competency_id": 501,
            "name": "General Ledger",
            "required_level": 4,
            "level": 3,
            "gap": 1,
            "mandatory": true
          },
          {
            "competency_id": 502,
            "name": "Financial Reporting",
            "required_level": 3,
            "level": null,
            "gap": null,
            "mandatory": false
          }
        ],
        "interviews": {
          "count": 0,
          "scorecards_in": 0,
          "recommendations": {
            "strong_yes": 0,
            "yes": 0,
            "no": 0,
            "strong_no": 0
          }
        }
      },
      {
        "application_id": 3,
        "candidate": "Dev Dutta",
        "status": "Assessment",
        "stage": "Assessment",
        "rank": null,
        "tied": false,
        "composite": {
          "percent": 95,
          "complete": false,
          "parts": [
            {
              "round_no": 1,
              "name": "Aptitude",
              "percent": 95,
              "weight": 1
            }
          ],
          "missing": [
            {
              "round_no": 2,
              "name": "Reasoning",
              "reason": "in_progress"
            }
          ],
          "formula": "(Aptitude 95% x 1) / 1 = 95%"
        },
        "rounds": [
          {
            "round_no": 1,
            "name": "Aptitude",
            "state": "graded",
            "band": "strong",
            "qualified": true,
            "percent": 95,
            "pass_percent": 60,
            "weight": 1,
            "attempt_no": 1
          },
          {
            "round_no": 2,
            "name": "Reasoning",
            "state": "invited",
            "band": "pending",
            "qualified": null,
            "percent": null,
            "pass_percent": 60,
            "weight": 2,
            "attempt_no": 1
          }
        ],
        "verdict": {
          "value": null,
          "label": "No decision yet"
        },
        "competencies": [
          {
            "competency_id": 501,
            "name": "General Ledger",
            "required_level": 4,
            "level": null,
            "gap": null,
            "mandatory": true
          },
          {
            "competency_id": 502,
            "name": "Financial Reporting",
            "required_level": 3,
            "level": null,
            "gap": null,
            "mandatory": false
          }
        ],
        "interviews": {
          "count": 0,
          "scorecards_in": 0,
          "recommendations": {
            "strong_yes": 0,
            "yes": 0,
            "no": 0,
            "strong_no": 0
          }
        }
      }
    ],
    "ranked": 2
  }
}

export const EMPTY_JSON = {
  "status": 1,
  "data": {
    "job": {
      "id": 3,
      "title": "Quiet posting",
      "jobrole_id": 101
    },
    "tests": [
      {
        "round_no": 1,
        "name": "Aptitude",
        "weight": 1,
        "pass_percent": 60,
        "in_plan": true
      },
      {
        "round_no": 2,
        "name": "Reasoning",
        "weight": 2,
        "pass_percent": 60,
        "in_plan": true
      }
    ],
    "rows": [],
    "summary": {
      "candidates": 0,
      "ranked": 0,
      "not_ranked": 0
    },
    "total": 0,
    "limit": 500,
    "truncated": false
  }
}

export const ERRORS_JSON = {
  "one id": [
    422,
    {
      "status": 0,
      "message": "Choose two to five candidates to compare.",
      "data": null
    }
  ],
  "missing id": [
    404,
    {
      "status": 0,
      "message": "Application not found.",
      "data": null
    }
  ]
}
