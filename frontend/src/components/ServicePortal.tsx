import React, { useState } from "react";
import { FileText, Heart, Globe, Car, Home, ChevronRight, Search, Bell, Shield, Clock, Phone, ExternalLink } from "lucide-react";
import { t } from "../i18n";

interface ServicePortalProps {
  language: string;
  onSelectService: (serviceId: string) => void;
}

const SERVICE_META: Record<string, { fee: string; time: string; color: string; badge?: string }> = {
  birth_certificate:          { fee: "LKR 100", time: "1 Working Day",   color: "#003366", badge: "Popular" },
  marriage_certificate:       { fee: "LKR 100", time: "1 Working Day",   color: "#8D153A" },
  passport_application:       { fee: "From LKR 3,500", time: "3-5 Days", color: "#1a6b2a", badge: "New" },
  driving_licence:            { fee: "LKR 1,470", time: "5 Working Days", color: "#b45309" },
  grama_niladhari_certificate:{ fee: "LKR 50",  time: "Same Day",        color: "#6b21a8", badge: "Quick" },
  illustrative_water_connection: { fee: "Varies", time: "Varies",        color: "#0e7490" },
};

const SERVICE_ICONS: Record<string, React.ReactNode> = {
  birth_certificate:           <FileText size={28} />,
  marriage_certificate:        <Heart size={28} />,
  passport_application:        <Globe size={28} />,
  driving_licence:             <Car size={28} />,
  grama_niladhari_certificate: <Home size={28} />,
  illustrative_water_connection: <Shield size={28} />,
};

const QUICK_LINKS = [
  { label: { en: "eServices Portal", si: "ඊ-සේවා", ta: "ஈ-சேவைகள்" }, url: "https://eservices.gov.lk" },
  { label: { en: "Grama Niladhari", si: "ග්‍රාම නිලධාරී", ta: "கிராம உத்." }, url: "https://ds.gov.lk" },
  { label: { en: "Immigration Dept.", si: "ආගමන දෙපාර්.", ta: "குடிவரவு திணை." }, url: "https://www.immigration.gov.lk" },
  { label: { en: "Motor Traffic", si: "යන්ත්‍ර රථ ගම.", ta: "மோட்டார் போக்." }, url: "https://www.motortraffic.gov.lk" },
];

export const ServicePortal: React.FC<ServicePortalProps> = ({ language, onSelectService }) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");

  const categories = [
    { id: "all",      label: { en: "All Services", si: "සියලු සේවා", ta: "அனைத்து சேவைகள்" } },
    { id: "records",  label: { en: "Records & Certificates", si: "වාර්තා සහ සහතික", ta: "பதிவுகள் மற்றும் சான்றிதழ்கள்" } },
    { id: "travel",   label: { en: "Travel & Identity", si: "ගමන හා හැඳුනුම", ta: "பயண அடையாளம்" } },
    { id: "community",label: { en: "Community Services", si: "ප්‍රජා සේවා", ta: "சமுதாய சேவைகள்" } },
  ];

  const CATEGORY_MAP: Record<string, string[]> = {
    records:   ["birth_certificate", "marriage_certificate"],
    travel:    ["passport_application", "driving_licence"],
    community: ["grama_niladhari_certificate", "illustrative_water_connection"],
  };

  return (
    <div className="portal-page">
      {/* Public Notice Circular Ticker (gov.lk style) */}
      <div className="gov-notice-ticker">
        <span className="gov-ticker-badge">NOTICE</span>
        <span>{t(language, "govTicker")}</span>
      </div>

      {/* Hero Search */}
      <div className="portal-hero">
        <div className="portal-hero-inner">
          <div className="portal-hero-crest">
            <img src="/sri_lanka_crest.svg" alt="Sri Lanka Crest" width={60} height={60} onError={(e) => { (e.target as HTMLImageElement).style.display="none"; }} />
          </div>
          <h1>{t(language, "portalTitle")}</h1>
          <p>{t(language, "portalSubtitle")}</p>
          <div className="portal-search-row">
            <div className="portal-search-box">
              <Search size={18} className="search-icon" />
              <input
                type="text"
                placeholder={t(language, "searchServices")}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>
          <div className="portal-stats-row">
            <span><Shield size={14} /> {t(language, "statSecure")}</span>
            <span><Clock size={14} /> {t(language, "statAvailable")}</span>
            <span><Phone size={14} /> 1919 Helpline</span>
          </div>
        </div>
      </div>

      {/* Category Filter */}
      <div className="portal-categories">
        {categories.map(cat => (
          <button
            key={cat.id}
            className={`cat-pill ${selectedCategory === cat.id ? "active" : ""}`}
            onClick={() => setSelectedCategory(cat.id)}
          >
            {cat.label[language as "en" | "si" | "ta"] || cat.label.en}
          </button>
        ))}
      </div>

      {/* Service Cards Grid */}
      <div className="portal-services-grid" id="services">
        {Object.entries(SERVICE_META)
          .filter(([id]) => {
            const matchSearch = !searchQuery || id.replace(/_/g, " ").includes(searchQuery.toLowerCase());
            const matchCat = selectedCategory === "all" || (CATEGORY_MAP[selectedCategory] || []).includes(id);
            return matchSearch && matchCat;
          })
          .map(([id, meta], idx) => (
            <button
              key={id}
              className={`service-card aos-fade-up aos-delay-${(idx % 6) + 1}`}
              onClick={() => onSelectService(id)}
              style={{ "--card-color": meta.color } as React.CSSProperties}
            >
              <div className="service-card-header">
                <div className="service-card-icon" style={{ background: meta.color }}>
                  {SERVICE_ICONS[id] || <FileText size={28} />}
                </div>
                {meta.badge && <span className="service-badge">{meta.badge}</span>}
              </div>
              <div className="service-card-title">
                {t(language, `service_${id}`) || id.replace(/_/g, " ").replace(/\b\w/g, l => l.toUpperCase())}
              </div>
              <div className="service-card-meta">
                <span className="service-fee">{meta.fee}</span>
                <span className="service-time"><Clock size={12} /> {meta.time}</span>
              </div>
              <div className="service-card-action">
                {t(language, "startService")} <ChevronRight size={15} />
              </div>
            </button>
          ))}
      </div>

      {/* 3-Step Citizen Guide (gov.lk style) */}
      <section className="portal-how-section aos-fade-up aos-delay-2">
        <h2>{t(language, "howTitle")}</h2>
        <div className="portal-how-grid">
          <div className="portal-how-card">
            <div className="how-num">01</div>
            <h4>{t(language, "how1Title")}</h4>
            <p>{t(language, "how1Desc")}</p>
          </div>
          <div className="portal-how-card">
            <div className="how-num">02</div>
            <h4>{t(language, "how2Title")}</h4>
            <p>{t(language, "how2Desc")}</p>
          </div>
          <div className="portal-how-card">
            <div className="how-num">03</div>
            <h4>{t(language, "how3Title")}</h4>
            <p>{t(language, "how3Desc")}</p>
          </div>
        </div>
      </section>

      {/* Quick Links */}
      <div className="portal-quick-links">
        <h3>{t(language, "quickLinks")}</h3>
        <div className="quick-links-row">
          {QUICK_LINKS.map((ql, i) => (
            <a key={i} href={ql.url} target="_blank" rel="noreferrer" className="quick-link-chip">
              {ql.label[language as "en" | "si" | "ta"] || ql.label.en}
              <ExternalLink size={11} />
            </a>
          ))}
        </div>
      </div>

      {/* Alert Banner */}
      <div className="portal-notice">
        <Bell size={16} />
        <span>{t(language, "portalNotice")}</span>
      </div>
    </div>
  );
};
