import React, { useState } from "react";
import { FileText, ChevronRight, Search, Bell, Shield, Clock, ExternalLink } from "lucide-react";
import { t } from "../i18n";

interface ServicePortalProps {
  language: string;
  services: Array<{
    service_id: string;
    title?: Record<string, string>;
    department?: Record<string, string>;
    description?: Record<string, string>;
    category?: string;
    color?: string;
    badge?: string;
    is_illustrative?: boolean;
    processing_time?: string;
  }>;
  onSelectService: (serviceId: string) => void;
}

const QUICK_LINKS = [
  { label: { en: "eServices Portal", si: "ඊ-සේවා", ta: "ஈ-சேவைகள்" }, url: "https://eservices.gov.lk" },
  { label: { en: "Grama Niladhari", si: "ග්‍රාම නිලධාරී", ta: "கிராம உத்." }, url: "https://ds.gov.lk" },
  { label: { en: "Immigration Dept.", si: "ආගමන දෙපාර්.", ta: "குடிவரவு திணை." }, url: "https://www.immigration.gov.lk" },
  { label: { en: "Motor Traffic", si: "යන්ත්‍ර රථ ගම.", ta: "மோட்டார் போக்." }, url: "https://www.motortraffic.gov.lk" },
];

export const ServicePortal: React.FC<ServicePortalProps> = ({ language, services, onSelectService }) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");

  const categories = [
    { id: "all",      label: { en: "All Services", si: "සියලු සේවා", ta: "அனைத்து சேவைகள்" } },
    { id: "records",  label: { en: "Records & Certificates", si: "වාර්තා සහ සහතික", ta: "பதிவுகள் மற்றும் சான்றிதழ்கள்" } },
    { id: "community",label: { en: "Community Services", si: "ප්‍රජා සේවා", ta: "சமுதாய சேவைகள்" } },
  ];

  const visibleServices = services.filter((service) => {
    const query = searchQuery.trim().toLowerCase();
    const searchable = [
      service.service_id,
      service.title?.en,
      service.title?.si,
      service.title?.ta,
      service.department?.en,
      service.department?.si,
      service.department?.ta
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    const matchSearch = !query || searchable.includes(query);
    const matchCategory =
      selectedCategory === "all" || service.category === selectedCategory;
    return matchSearch && matchCategory;
  });

  return (
    <div className="portal-page">
      <div className="gov-notice-ticker">
        <span className="gov-ticker-badge">NOTICE</span>
        <span>{t(language, "govTicker")}</span>
      </div>

      <div className="portal-hero" data-tour-target="portal-services">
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
                aria-label={t(language, "searchServices")}
              />
            </div>
          </div>
          <div className="portal-stats-row">
            <span><Shield size={14} /> {t(language, "statSecure")}</span>
            <span><Clock size={14} /> {t(language, "statAvailable")}</span>
          </div>
        </div>
      </div>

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

      <div className="portal-services-grid" id="services">
        {visibleServices.length === 0 ? (
          <div className="card" style={{ gridColumn: "1 / -1", textAlign: "center", color: "var(--text-muted)" }}>
            {services.length === 0 ? t(language, "loadingServices") : t(language, "noServicesMatch")}
          </div>
        ) : (
          visibleServices.map((service, idx) => {
            const color = service.color || "#003366";
            const title =
              service.title?.[language] ||
              service.title?.en ||
              t(language, `service_${service.service_id}`) ||
              service.service_id.replace(/_/g, " ");
            const description = service.description?.[language] || service.description?.en;
            const department = service.department?.[language] || service.department?.en;
            const time = service.processing_time || "As applicable";
            const badge =
              service.badge || (service.is_illustrative ? "Illustrative" : undefined);
            const icon =
              service.category === "community" ? <Shield size={28} /> : <FileText size={28} />;
            return (
              <button
                key={service.service_id}
                className={`service-card aos-fade-up aos-delay-${(idx % 6) + 1}`}
                onClick={() => onSelectService(service.service_id)}
                style={{ "--card-color": color } as React.CSSProperties}
              >
                <div className="service-card-header">
                  <div className="service-card-icon" style={{ background: color }}>
                    {icon}
                  </div>
                  {badge && <span className="service-badge">{badge}</span>}
                </div>
                <div className="service-card-title">{title}</div>
                {description && <p className="service-card-description">{description}</p>}
                {department && <div className="service-card-department">{department}</div>}
                <div className="service-card-meta">
                  <span className="service-time"><Clock size={12} /> {time}</span>
                </div>
                <div className="service-card-action">
                  {t(language, "startService")} <ChevronRight size={15} />
                </div>
              </button>
            );
          })
        )}
      </div>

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

      <div className="portal-notice">
        <Bell size={16} />
        <span>{t(language, "portalNotice")}</span>
      </div>
    </div>
  );
};
