"""Bangun public/mujahidin-frontend.pdf. Edit isi di bawah lalu: python3 scripts/build-resume.py"""
from pathlib import Path

from reportlab.lib.colors import HexColor
from reportlab.lib.enums import TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (CondPageBreak, HRFlowable, KeepTogether, ListFlowable, ListItem, Paragraph,
                                SimpleDocTemplate, Spacer, Table, TableStyle)

OUT = Path(__file__).resolve().parent.parent / "public" / "mujahidin-frontend.pdf"
BLUE, GRAY, TEXT = HexColor("#1f5f99"), HexColor("#555555"), HexColor("#222222")

S = {
    "name": ParagraphStyle("name", fontName="Helvetica-Bold", fontSize=24, leading=27, textColor=TEXT),
    "role": ParagraphStyle("role", fontName="Helvetica-Bold", fontSize=12, leading=15, textColor=BLUE),
    "contact": ParagraphStyle("contact", fontName="Helvetica", fontSize=8.5, leading=11, textColor=GRAY),
    "h": ParagraphStyle("h", fontName="Helvetica-Bold", fontSize=10.5, leading=13, textColor=BLUE, spaceBefore=12),
    "body": ParagraphStyle("body", fontName="Helvetica", fontSize=9, leading=13, textColor=TEXT),
    "title": ParagraphStyle("title", fontName="Helvetica-Bold", fontSize=9, leading=12, textColor=TEXT),
    "date": ParagraphStyle("date", fontName="Helvetica-Oblique", fontSize=8.5, leading=12, textColor=GRAY, alignment=TA_RIGHT),
    "sub": ParagraphStyle("sub", fontName="Helvetica", fontSize=9, leading=12, textColor=GRAY),
    "tech": ParagraphStyle("tech", fontName="Helvetica", fontSize=8.5, leading=12, textColor=GRAY),
}


def link(url, label=None):
    return f'<a href="{url}" color="#1f5f99">{label or url}</a>'


def bullets(items):
    return ListFlowable(
        [ListItem(i if isinstance(i, list) else Paragraph(i, S["body"]), leftIndent=10) for i in items],
        bulletType="bullet", start="•", bulletFontSize=8, leftIndent=10, bulletOffsetY=-1,
    )


def section(title, *body):
    rule = HRFlowable(width="100%", thickness=0.8, color=TEXT, spaceBefore=2, spaceAfter=6)
    # pindah halaman dulu kalau sisa ruang < 3 cm, jadi judul tidak tertinggal sendirian
    return [CondPageBreak(30 * mm), Paragraph(title, S["h"]), rule, *body]


def entry(title, period, place, points):
    head = Table([[Paragraph(title, S["title"]), Paragraph(period, S["date"])]], colWidths=["70%", "30%"])
    head.setStyle(TableStyle([("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                              ("TOPPADDING", (0, 0), (-1, -1), 0), ("BOTTOMPADDING", (0, 0), (-1, -1), 0)]))
    return KeepTogether([head, Paragraph(place, S["sub"]), Spacer(0, 2), bullets(points), Spacer(0, 7)])


def projects(items):
    out = []
    for name, url, desc, tech in items:
        title = f"<b>{name}</b>" + (f" ({link(url)})" if url else "")
        out.append([Paragraph(f"{title}: {desc}", S["body"]), Paragraph(f"Tech: {tech}", S["tech"])])
    return bullets(out)


WORK = [
    ("Frontend Web Developer", "Mar 2023 - Present", "Sandbox Indonesia Juara, Klaten, Central Java, Indonesia", [
        "Delivered enterprise web platforms for government and business clients with React and Next.js, from admin "
        "dashboards and management portals to national-scale WebGIS systems such as Sifortuna.",
        "Built advanced data tables, interactive charts, and multi-format export that turn complex data into clear, "
        "usable interfaces.",
        "Shipped SEO-friendly landing pages and company profile sites with close attention to performance and UI detail.",
    ]),
    ("Mentor Frontend Web", "Jan 2023 - Jun 2023", "Pondok IT, Yogyakarta, Indonesia", [
        "Mentored aspiring developers from HTML and CSS through JavaScript and React.js.",
        "Designed structured learning tracks, reviewed student code, and guided students to ship real projects that "
        "followed modern development practices.",
    ]),
    ("Frontend Web Developer", "Nov 2022 - Mar 2023", "1000 StartUp Digital x Gadjah Mada University, Yogyakarta, Indonesia", [
        "Co-built and launched Team Up, an incubator platform for university startups, in an agile team.",
        "Turned design mockups into responsive, interactive interfaces and delivered the API integration and "
        "onboarding flows.",
    ]),
]

EDUCATION = [
    ("Bachelor of Information Systems", "Jul 2026 - Present", "Universitas Terbuka, Jakarta, Indonesia", [
        "Studying core computer science, software engineering, and data architecture while balancing coursework "
        "with hands-on development work.",
        "Manage my own study schedule and apply what I learn in class to real projects.",
    ]),
    ("Web Engineering Program", "Jan 2022 - Dec 2024", "Pondok IT, Yogyakarta, Indonesia", [
        "Completed an intensive web engineering program alongside character-building and personal development training.",
        "Worked through simulated high-pressure development projects in teams, building leadership, accountability, "
        "and communication skills for real industry workflows.",
    ]),
    ("Islamic Studies", "Jul 2017 - Jun 2021", "PPTQ Imam An Nawawi, Tegal, Central Java, Indonesia", [
        "Completed high school equivalent education, balancing the national curriculum with the discipline of "
        "Islamic boarding school life.",
        "Built analytical thinking, time management, resilience, and problem-solving skills through daily "
        "collaboration in a structured, communal environment.",
    ]),
]

SKILLS = [
    "<b>Languages:</b> JavaScript (ES6+), TypeScript, HTML, CSS, Sass, PHP, Python, SQL (MySQL, PostgreSQL)",
    "<b>Frameworks &amp; Libraries:</b> React.js, Next.js, Vue.js, Nuxt.js, Astro, React Native, Redux, Pinia, Zustand, "
    "Node.js, Express.js, Tailwind CSS, Bootstrap, shadcn/ui, Reka UI",
    "<b>WebGIS:</b> Leaflet, MapLibre, Turf.js, Google Maps JavaScript API",
    "<b>Backend &amp; Cloud:</b> Supabase (PostgreSQL, Row Level Security, Auth), RESTful API Integration, "
    "GitHub Actions, Cloudflare Workers, Docker, Nginx, Vercel, Netlify",
    "<b>Tools &amp; Others:</b> Git/GitHub, npm, Yarn, pnpm, Postman, Swagger, Insomnia, Figma, Canva, Claude, "
    "Gemini API, Responsive Web Design",
]

PRO_PROJECTS = [
    ("Profitku", "https://profitku.id", "Integrated enterprise management platform with performance evaluation, SWOT "
     "analysis, KPI tracking, and organizational analytics, delivered as a landing page and an admin dashboard with "
     "data visualization.", "Next.js, React.js, Golang, Bootstrap"),
    ("Sifortuna", "https://sifortuna.tanamanpangan.pertanian.go.id", "National-scale WebGIS platform for monitoring "
     "plant pest and disease distribution, integrating Leaflet, Django, and Google Earth Engine, with a landing page "
     "and a CMS-backed admin dashboard.", "React.js, Django, Leaflet, Google Earth Engine, Bootstrap"),
    ("Digdaya Masjid NU", "https://masjid.nu.id", "Landing portal and nationwide directory of Nahdlatul Ulama mosques, "
     "with a finder for congress participants, advanced location filters, detailed mosque profiles, and an "
     "interactive map.", "Next.js, Tailwind CSS, Google Maps JavaScript API"),
    ("Desa Pintar", "https://desapintar.co.id", "Smart village platform with integrated admin tools (HRIS, CMS), "
     "citizen services, and WebGIS visualization.",
     "Next.js, React.js, TypeScript, Tailwind CSS, Bootstrap, Django, Leaflet"),
    ("Emondadu", None, "Village planning and budgeting dashboard covering the full fiscal-year cycle from RT "
     "proposals and deliberation to the village work plan, fund disbursement, and progress reporting, with "
     "role-based views and geotagged photo evidence on a map.", "React.js, Redux, Django, Bootstrap, Sass, Leaflet"),
    ("Dilan", "https://dilan.klaten.go.id", "Digital governance system for villages in Klaten Regency, with regional "
     "administration, geospatial visualization, and citizen services.",
     "Next.js, React.js, Tailwind CSS, Bootstrap, Django, Leaflet"),
    ("Simpatiku", "https://simpatiku.kutaitimurkab.go.id", "Public service management platform for Kutai Timur "
     "Regency, combining a landing page with an admin dashboard.", "Next.js, React.js, Bootstrap, Django"),
    ("Kanal Tapem", None, "Regional governance admin platform covering master data, budget plans, business trips, "
     "procurement, honorarium, and an incoming letter disposition workflow.", "React.js, Bootstrap, Golang"),
    ("Siap", None, "Land administration information system with interactive map visualization of land parcels and "
     "ownership data.", "React.js, Bootstrap, Django, Leaflet"),
    ("Broom", None, "Booking and scheduling platform for padel courts, serving venue owners and players.",
     "React.js, Bootstrap, Python, Leaflet, Google Maps JavaScript API"),
]

PERSONAL_PROJECTS = [
    ("FinDesk", "https://findesk.mujahidin.my.id", "Finance and accounting system running the full cycle from "
     "invoices and bills to bank reconciliation, Indonesian VAT and withholding tax, and financial statements, on "
     "one immutable general ledger with maker-checker approval, multi-currency, and a 90-day cash forecast.",
     "Vue.js, TypeScript, Tailwind CSS, Reka UI, Supabase"),
    ("Sopi", "https://sopi.mujahidin.my.id", "Omnichannel sales system for multi-outlet retail where the online store, "
     "POS, and B2B sales share one catalog, stock, and pricing logic, with shift cashiering, quote-to-invoice credit "
     "control, promotions, loyalty, and commission.", "Vue.js, TypeScript, Tailwind CSS, Supabase"),
    ("WorkDesk", "https://workdesk.mujahidin.my.id", "Daily reporting and HRIS hub with attendance, leave, overtime, "
     "business trips, payroll, team chat, and Excel/PDF export, plus an AI command bar that prepares actions for "
     "the user to confirm.", "React.js, TypeScript, Tailwind CSS, Supabase"),
    ("StockDesk", "https://stockdesk.mujahidin.my.id", "Multi-warehouse inventory system with bin-level WMS, FEFO "
     "picking, stock opname, FIFO/average valuation, and a read-only AI assistant that answers stock questions "
     "within the user's permissions.", "React.js, TypeScript, Tailwind CSS, Supabase"),
    ("Ruang Materi", "https://ruang-materi.mujahidin.my.id", "Free programming learning platform in Bahasa Indonesia "
     "with 17 courses, in-browser code exercises, spaced-repetition flashcards, server-graded exams, verifiable "
     "certificates, and offline PWA support.", "Astro, React.js, TypeScript, Tailwind CSS, Supabase"),
    ("Mekar Ayu", "https://mekar-ayu.vercel.app", "Privacy-first menstrual cycle tracker that keeps all data on the "
     "device, with phase predictions, daily logging, and PDF/Excel/JSON export.", "React.js, TypeScript, IndexedDB"),
]

CERTIFICATES = [
    "Claude AI - Tixu.ai (2026)", "Frontend Web - Pondok IT (2024)", "React + Redux Certified - SoloLearn (2023)",
    "JavaScript Developer - SoloLearn (2023)", "Responsive Web Design - SoloLearn (2023)",
    "Web Development Fundamentals - SoloLearn (2023)",
]

LANGUAGES = ["Indonesian - Native", "English - Intermediate (Professional Working Proficiency)",
             "Arabic - Basic (Reading)", "Japanese - Beginner"]

ABOUT = (
    "Frontend Developer with over 4 years of experience building clean, responsive, and user-focused web "
    "applications. Most of my work is data-heavy: admin dashboards, management systems, and enterprise portals for "
    "government and business clients, built mainly with React, Next.js, and Vue.js. I specialize in WebGIS, turning "
    "spatial data into interactive maps with Leaflet, MapLibre, and Turf.js, and I also build high-converting landing "
    "pages. Beyond the frontend, I ship full-stack business apps on Supabase with database-enforced permissions and "
    "automate workflows with GitHub Actions and Cloudflare Workers. I care about clean, maintainable code, fast "
    "loading, and layouts that hold up on any screen."
)

story = [
    Paragraph("MUJAHIDIN", S["name"]),
    Paragraph("Frontend Web Developer", S["role"]),
    Paragraph("Jakarta, Indonesia | +62 877 3045 0690 | " + link("mailto:mujahidin28394@gmail.com", "mujahidin28394@gmail.com"), S["contact"]),
    Paragraph(" | ".join(link(u) for u in ["https://mujahidin.my.id", "https://www.linkedin.com/in/mujahidin18",
                                           "https://github.com/mujahidinnn"]), S["contact"]),
    *section("ABOUT ME", Paragraph(ABOUT, S["body"])),
    *section("WORK EXPERIENCES", *[entry(*w) for w in WORK]),
    *section("EDUCATION", *[entry(*e) for e in EDUCATION]),
    *section("TECH SKILLS", bullets(SKILLS)),
    *section("PROFESSIONAL &amp; FEATURED PROJECTS", projects(PRO_PROJECTS),
             Paragraph("More projects at " + link("https://mujahidin.my.id/projects"), S["body"])),
    *section("PERSONAL PROJECTS", projects(PERSONAL_PROJECTS), Paragraph("More at " + link("https://mujahidin.my.id/portfolios") + " and technical writing at "
              + link("https://mujahidin.my.id/blog"), S["body"])),
    *section("CERTIFICATES", bullets(CERTIFICATES)),
    *section("LANGUAGES", bullets(LANGUAGES)),
]

SimpleDocTemplate(str(OUT), pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm,
                  bottomMargin=16 * mm, title="Mujahidin - Frontend Web Developer", author="Mujahidin").build(story)
print(OUT)
