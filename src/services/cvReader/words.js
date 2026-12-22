// Words that give away what a piece of text is
const JOB_TITLE = /\b(engineer|developer|programmer|designer|architect|analyst|scientist|manager|director|lead|leader|head|officer|consultant|administrator|assistant|associate|coordinator|specialist|technician|intern|trainee|apprentice|tester|teacher|tutor|lecturer|researcher|nurse|doctor|accountant|bookkeeper|auditor|lawyer|attorney|paralegal|writer|editor|photographer|marketer|recruiter|supervisor|clerk|cashier|agent|representative|driver|chef|waiter|waitress|mechanic|electrician|founder|co-founder|owner|president|ceo|cto|cfo|freelancer|contractor|volunteer)\b/i;

const SCHOOL = /\b(university|universiteit|college|school|institute|institution|academy|polytechnic|faculty|bootcamp)\b/i;

const splitParts = (line) => line.split(/\s+[|·•–—-]\s+|\s*\|\s*|\t/).map((part) => part.trim()).filter(Boolean);

module.exports = { JOB_TITLE, SCHOOL, splitParts };
