import type { CoreTabId, OptionalModuleId, TabId } from './types';

export interface ModuleDefinition {
  id: TabId;
  label: string;
  shortLabel: string;
  category: 'base' | 'optionnel';
  description: string;
}

/**
 * Les 11 onglets de base (v1) + Paramètres.
 * Structure extensible : ajouter un onglet consiste à déclarer son entrée ici
 * et à enregistrer son composant dans le routeur UI.
 */
export const CORE_MODULES: ModuleDefinition[] = [
  { id: 'dashboard', label: 'Tableau de bord', shortLabel: 'Tableau', category: 'base', description: 'Indicateurs clés, stocks faibles, dépenses, ventes et alertes médicaments.' },
  { id: 'ventes', label: 'Ventes', shortLabel: 'Ventes', category: 'base', description: 'Enregistrement des ventes et déduction automatique du stock.' },
  { id: 'depenses', label: 'Dépenses', shortLabel: 'Dépenses', category: 'base', description: 'Suivi des dépenses financières et consommations depuis le stock.' },
  { id: 'animaux', label: 'Animaux', shortLabel: 'Animaux', category: 'base', description: 'Registre du cheptel, état sanitaire et mouvements d’animaux.' },
  { id: 'stock', label: 'Stock', shortLabel: 'Stock', category: 'base', description: 'Soldes en temps réel calculés par cumul immuable des mouvements.' },
  { id: 'inventaire', label: 'Inventaire', shortLabel: 'Inventaire', category: 'base', description: 'Comptage physique et génération d’ajustements tracés.' },
  { id: 'produits', label: 'Produits', shortLabel: 'Produits', category: 'base', description: 'Catalogue des produits récoltés et transformés de la ferme.' },
  { id: 'medicaments', label: 'Médicaments', shortLabel: 'Médicaments', category: 'base', description: 'Suivi par lot, dates de péremption et alertes de renouvellement.' },
  { id: 'commandes', label: 'Demandes et commandes', shortLabel: 'Commandes', category: 'base', description: 'Besoins terrain, commandes fournisseurs et réception en stock.' },
  { id: 'entrees', label: 'Entrées (réceptions)', shortLabel: 'Entrées', category: 'base', description: 'Journal complet des réceptions avec date, quantité, motif et auteur.' },
  { id: 'sorties', label: 'Sorties', shortLabel: 'Sorties', category: 'base', description: 'Journal complet des sorties de marchandises, médicaments et animaux.' },
];

/**
 * 5 modules optionnels hérités de l'ancien système.
 * Architecture prête en v1 — désactivés par défaut tant que non confirmés par ferme.
 */
export const OPTIONAL_MODULES: ModuleDefinition[] = [
  { id: 'abattages', label: 'Abattages par parties', shortLabel: 'Abattages', category: 'optionnel', description: 'Découpe par espèce, rendement carcasse et mise en stock des pièces.' },
  { id: 'lait', label: 'Production de lait', shortLabel: 'Lait', category: 'optionnel', description: 'Traite journalière par vache et valorisation mensuelle.' },
  { id: 'main_oeuvre', label: 'Main-d’œuvre & Salaires', shortLabel: 'Salaires', category: 'optionnel', description: 'Employés, avances et paiements mensuels.' },
  { id: 'clients_credits', label: 'Clients & Crédits', shortLabel: 'Clients', category: 'optionnel', description: 'Carnet clients, ventes à crédit et encaissements partiels.' },
  { id: 'rapports_pdf', label: 'Rapports PDF', shortLabel: 'Rapports', category: 'optionnel', description: 'Export journalier et mensuel au format PDF hors ligne.' },
];

export function getActiveNavigation(enabledOptional: OptionalModuleId[]): ModuleDefinition[] {
  const activeOptional = OPTIONAL_MODULES.filter((m) => enabledOptional.includes(m.id as OptionalModuleId));
  return [
    ...CORE_MODULES,
    ...activeOptional,
    {
      id: 'parametres' as CoreTabId,
      label: 'Paramètres',
      shortLabel: 'Réglages',
      category: 'base',
      description: 'Devise, sous-domaine de ferme, modules activables et sécurité.',
    },
  ];
}
