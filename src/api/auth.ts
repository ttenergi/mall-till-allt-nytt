import { Router, Request, Response } from 'express';
import crypto from 'crypto';

// Hämta credentials från miljövariabler
const VALID_USERNAME = process.env.WEB_USERNAME || 'parkgatan';
const VALID_PASSWORD = process.env.WEB_PASSWORD || 'changeme';

// Session interface
interface Session {
    username: string;
    loginTime: string;
    expiresAt: Date;
}

// Enkel session-lagring (i produktion använd Redis eller databas)
const sessions = new Map<string, Session>();

// Generera session token
function generateSessionToken(): string {
    return crypto.randomBytes(32).toString('hex');
}

// Skapa router
const router = Router();

// Login endpoint
router.post('/login', (req: Request, res: Response) => {
    const { username, password } = req.body;

    // Validera credentials
    if (username === VALID_USERNAME && password === VALID_PASSWORD) {
        // Skapa session
        const token = generateSessionToken();
        const sessionData: Session = {
            username,
            loginTime: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) // 24 timmar
        };

        sessions.set(token, sessionData);

        res.json({
            success: true,
            token,
            user: username,
            expiresIn: '24h'
        });
    } else {
        // Fel credentials
        res.status(401).json({
            success: false,
            message: 'Fel användarnamn eller lösenord'
        });
    }
});

// Validate session endpoint
router.post('/validate', (req: Request, res: Response): Response => {
    const { token } = req.body;

    if (!token) {
        return res.status(401).json({ valid: false });
    }

    const session = sessions.get(token);

    if (session && session.expiresAt > new Date()) {
        return res.json({
            valid: true,
            user: session.username
        });
    } else {
        // Ta bort utgången session
        if (session) {
            sessions.delete(token);
        }
        return res.status(401).json({ valid: false });
    }
});

// Logout endpoint
router.post('/logout', (req: Request, res: Response) => {
    const { token } = req.body;

    if (token && sessions.has(token)) {
        sessions.delete(token);
    }

    res.json({ success: true });
});

// Middleware för att validera token
export function requireAuth(req: Request, res: Response, next: Function): Response | void {
    const token = req.headers.authorization?.replace('Bearer ', '');

    if (!token) {
        return res.status(401).json({ error: 'No token provided' });
    }

    const session = sessions.get(token);

    if (session && session.expiresAt > new Date()) {
        (req as any).user = session.username;
        next();
    } else {
        return res.status(401).json({ error: 'Invalid or expired token' });
    }
}

// Rensa utgångna sessioner var 10:e minut
setInterval(() => {
    const now = new Date();
    for (const [token, session] of sessions.entries()) {
        if (session.expiresAt <= now) {
            sessions.delete(token);
        }
    }
}, 10 * 60 * 1000);

export default router;