import React from 'react';
import { BellRing, CheckCircle, Bug, Rocket } from 'lucide-react';

interface UpdateItem {
  version: string;
  date: string;
  features: string[];
  fixes: string[];
  featureId?: string;
}

const updates: UpdateItem[] = [
  {
    version: "2.3.0",
    date: "Aujourd'hui",
    features: [
      "**Export & Partage Multi-Formats** : Exportez vos études en PDF, DOC, DOCX, Markdown ou JPG avec une mise en page épurée sur fond blanc utilisant la couleur de vos boutons, prête à télécharger ou partager.",
      "**Transfert entre appareils JW Study** : Envoyez une étude d'une application JW Study à une autre (fichier `.jwstudy`, lien d'import automatique ou code `JWSTUDY1:`).",
      "**Médias intégrés au bon endroit** : Les images, vidéos et citations d'articles sont placées directement à côté des points correspondants (y compris automatiquement à l'ouverture des études déjà enregistrées).",
      "**Cantiques d'ouverture et de fin pour les discours** : Chaque discours inclut désormais un cantique d'ouverture et un cantique de fin issus du recueil officiel *Chantons joyeusement*, avec numéro, titre, lien et formule habituelle."
    ],
    fixes: [
      "**Structure des discours affinée** : Les discours suivent un plan concis suivi du texte complet prêt à prononcer.",
      "**Réponses détaillées enrichies** : Les études du Cahier et de La Tour de Garde incluent les extraits exacts et les versets bibliques expliqués avant les commentaires."
    ]
  },
  {
    version: "2.2.2",
    date: "16 Mars 2026",
    features: [
      "**Nouveau Guide des Icônes (Tutoriel)** : L'onglet Tutoriel inclut désormais une description détaillée de chaque icône du menu avec des explications claires intégrées directement sur la page.",
      "**Mises à jour épurées** : Les notes de version mettent en avant les nouveautés publiques pertinentes pour votre étude quotidienne."
    ],
    fixes: [
      "**Téléchargement PDF Amélioré** : La génération de PDF conserve fidèlement la mise en forme (images, italique, gras et police).",
      "**Visualisation des Images** : Les illustrations des articles sont correctement extraites et intégrées dans vos préparations.",
      "**Mise en forme standardisée** : Hiérarchie claire facilitant l'étude et la préparation aux réunions.",
      "**Gestion des pics de trafic** : Affichage de messages clairs lorsque le service est temporairement sollicité."
    ]
  },
  {
    version: "2.2.1",
    date: "15 Mars 2026",
    features: [
      "**Aperçu d'Article Enrichi** : Lors de la confirmation d'un article, l'application extrait automatiquement le **Thème**, le **Thème Principal** et le **Verset Clé** en plus de l'image et du titre.",
      "**Extraction Améliorée des Médias** : Détection plus fiable de l'illustration principale de chaque article."
    ],
    fixes: [
      "**Tentatives automatiques** : Nouvelle tentative automatique en cas de ralentissement temporaire du service.",
      "**Résilience accrue** : Repli automatique vers la recherche officielle lorsqu'un lien direct ne répond pas immédiatement."
    ]
  },
  {
    version: "2.2.0",
    date: "15 Mars 2026",
    features: [
      "**Extraction fiable et rapide** : Les métadonnées (images, titres, descriptions) sont extraites avec précision lors de la confirmation des articles.",
      "**Priorité aux Liens Directs** : Lorsqu'un lien direct est fourni, l'application analyse directement la page originale pour garantir une fidélité maximale.",
      "**Recherche Ciblée** : Pour les recherches par mots-clés, l'application interroge simultanément les sources bibliques officielles."
    ],
    fixes: [
      "Amélioration des délais de chargement pour les articles volumineux."
    ]
  },
  {
    version: "2.1.0",
    date: "02 Mars 2026",
    features: [
      "**Refonte Prédication & Discours** : Interface étape par étape fluide pour préparer présentations et discours.",
      "**Suivi de Progression Visuel** : Barres de progression dynamiques dans les formulaires complexes."
    ],
    fixes: [
      "Sauvegarde locale automatique des étapes en cours dans les formulaires."
    ]
  },
  {
    version: "2.0.5",
    date: "24 Février 2025",
    features: [
      "**PWA Complète** : Application installable sur Android et iOS avec prise en charge hors ligne.",
      "**Thème Dynamique** : Contraste automatique du texte et des boutons selon les couleurs choisies.",
      "**Suggestion de Cantiques** : Intégration de cantiques issus du recueil *Chantons joyeusement*.",
      "**Recherche de Couleurs** : Choisissez vos couleurs par nom ou par code hexadécimal."
    ],
    fixes: [
      "Amélioration de la gestion des erreurs réseau et du cache hors ligne."
    ]
  },
  {
    version: "2.0.4",
    date: "23 Février 2025",
    features: [
      "**Onglet Recherches Avancées** : Posez une question biblique pour obtenir une synthèse complète avec ses sources officielles.",
      "**Amélioration de l'interface mobile** : Barre latérale fluide et ergonomique sur téléphone."
    ],
    fixes: [
      "Meilleure gestion des champs de liens facultatifs dans les différents onglets."
    ]
  },
  {
    version: "1.2.0",
    date: "26 Octobre 2024",
    features: [
      "**Onglet Prédication** : Préparez vos présentations de porte-en-porte, nouvelles visites et cours bibliques.",
      "**Historique organisé** : Classement clair par catégorie (Cahier, Tour de Garde, Prédication, Recherches, Discours)."
    ],
    fixes: [
      "Amélioration des exports et du mode lecture immersif."
    ]
  },
  {
    version: "1.0.0",
    date: "12 Octobre 2024",
    features: [
      "Lancement initial de JW Study Pro.",
      "Préparation de la Tour de Garde et du Cahier Vie et Ministère.",
      "Historique local hors ligne et personnalisation des couleurs."
    ],
    fixes: [
      "Optimisation de l'installation PWA."
    ]
  }
];

const Updates: React.FC = () => {
  const renderItem = (text: string) => {
    const parts = text.split('**');
    if (parts.length >= 3) {
      return (
        <div className="mb-6">
          <strong className="text-white font-black tracking-wide block text-xl mb-2">{parts[1]}</strong>
          <span className="text-white/70 leading-relaxed block pl-4 border-l-2 border-[var(--btn-color)]/50">{parts.slice(2).join('**').replace(/^ : /, '')}</span>
        </div>
      );
    }
    return <div className="text-white/70 leading-relaxed block pl-4 border-l-2 border-white/20 mb-6">{text}</div>;
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-20 max-w-5xl mx-auto">
      <div className="flex items-center space-x-4 mb-6">
        <div style={{ backgroundColor: 'var(--btn-color)', color: 'var(--btn-text)' }} className="p-4 rounded-2xl shadow-xl">
          <BellRing size={28} />
        </div>
        <div>
          <h2 className="text-3xl font-black tracking-tight uppercase">Mises à jour</h2>
          <p className="opacity-40 text-sm font-bold tracking-wide">Découvrez les nouveautés et améliorations.</p>
        </div>
      </div>

      <div className="space-y-12">
        {updates.map((update, index) => (
          <div key={index} className="bg-white/5 border border-white/10 rounded-[2rem] p-8 space-y-6 shadow-2xl relative overflow-hidden">
            <div className="absolute top-0 right-0 p-6 text-white/10 rotate-12">
              <Rocket size={48} />
            </div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <span className="text-[10px] font-black uppercase opacity-40 tracking-widest block mb-1">Version</span>
                <h3 className="text-3xl font-black uppercase tracking-tight" style={{ color: 'var(--btn-color)' }}>{update.version}</h3>
              </div>
              <span className="text-sm opacity-50 font-bold">{update.date}</span>
            </div>

            <div className="space-y-4 pt-4 border-t border-white/5">
              <p className="flex items-center space-x-2 text-white/70 font-bold text-lg uppercase tracking-wider mb-6"><CheckCircle size={20} className="text-emerald-500" /> Nouvelles Fonctionnalités</p>
              <div className="space-y-2">
                {update.features.map((feature, i) => (
                  <div key={i}>{renderItem(feature)}</div>
                ))}
              </div>
            </div>

            {update.fixes.length > 0 && (
              <div className="space-y-4 pt-4 border-t border-white/5">
                <p className="flex items-center space-x-2 text-white/70 font-bold text-lg uppercase tracking-wider mb-6"><Bug size={20} className="text-amber-500" /> Corrections et Optimisations</p>
                <div className="space-y-2">
                  {update.fixes.map((fix, i) => (
                    <div key={i}>{renderItem(fix)}</div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

export default Updates;