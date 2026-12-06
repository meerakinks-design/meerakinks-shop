// Quartiers et localités par commune d'Abidjan : liste de départ du sélecteur « Quartier » du formulaire de commande.
// Source : « Grille tarifaire de livraison par commune » (relevé du 5 décembre 2026), nettoyée :
//  - les segments tronqués du relevé (terminés par « … ») sont écartés, les listes « A – B – C » sont séparées en quartiers distincts ;
//  - le suffixe « , Abidjan » est retiré, les doublons exacts sont fusionnés ;
//  - fautes de frappe corrigées : « Abobo Boaoulé » → Abobo Baoulé, « Biétri » → Biétry, « Gonzagville » → Gonzagueville, « M'badon » → Mbadon.
// Williamsville (Adjamé) et Abatta (Cocody) sont des QUARTIERS, plus des communes : ils figurent donc ici.
// Les clés sont les noms EXACTS des zones de livraison de type Abidjan. Ajouter ou retirer un quartier : modifier cette liste ET ajouter une
// migration (voir prisma/migrations/20261206000000_quartiers) ; la vendeuse peut aussi gérer les quartiers depuis « Livraison » dans l'espace admin.
// Le choix « Autre » du formulaire est toujours proposé : un quartier absent de cette liste ne bloque jamais une commande.

export const QUARTIERS_BY_COMMUNE: Readonly<Record<string, readonly string[]>> = {
  'Abobo': [
    'Abadjin-Doumé', 'Abobo', 'Abobo Baoulé', 'Abobo Belle-Ville', 'Abobo Biabou', 'Abobo derrière rail', 'Abobo Djibi village', 'Abobo Doumé',
    'Abobo mairie', 'Abobo Sagbé derrière rail', 'Abobo Té', 'Aboboté', 'Académie', 'Adiapo-Doumé', 'Akeikoi', 'Djibi', 'Dokui', 'Godoumé',
    'Oguédoumé', 'PK 18',
  ],
  'Adjamé': [
    'Adjamé', 'Adjamé 220', 'Adjamé complexe', 'Adjamé Liberté', 'Adjamé sapeur-pompier', 'Agban', 'Bracodi', 'Fraternité Matin 220', 'Gare Nord',
    'Gendarmerie', 'Liberté', 'Niangon Adjamé', 'Université Abobo-Adjamé', 'Williamsville',
  ],
  'Attécoubé': [
    'Attécoubé', 'Banco', 'Cité Fairmont', 'Petit Banco',
  ],
  'Cocody': [
    '2 Plateaux et Vallon', 'Abatta', 'Abatta village', 'Akouédo', 'Angré 7e, 8e et 9e tranche', 'Angré 81/82', 'Angré Château', 'Angré Djibi',
    'Angré Djorobité 1 et 2', 'Anono', 'Attoban', 'Belle Côte', 'Blokosso', 'Bonoumin', 'Centre Blaukoss', 'CGK', 'CIAD', 'Cocody', 'Faya',
    'Golf', 'Institut Pasteur', 'Jules Verne', 'Les deux-Plateaux', 'Mbadon', 'Mpouto', 'Palmeraie', 'Riviera 2', 'Riviera 3', 'Riviera 4',
    'Synacassi 1',
  ],
  'Koumassi': [
    'Ancien Koumassi', 'Koumassi',
  ],
  'Marcory': [
    'Anoumabo', 'Biétry', 'Marcory', 'Zone 3', 'Zone 4',
  ],
  'Plateau': [
    'Le Plateau', 'Plateau',
  ],
  'Port-Bouët': [
    'Centre aéroport', 'Gonzagueville', 'Modeste', 'Port-Bouët', 'Vridi', 'Zone portuaire',
  ],
  'Treichville': [
    'Treichville',
  ],
  'Yopougon': [
    'Abadjin-Kouté', 'Akoué Santé', 'Akouèdo Attié', 'Ananeraie', 'Anonkoua-Kouté', 'Attiécoubé Diené', 'Attiécoubé Nématoulaye', 'Attiékoi',
    'Audoin Santé', 'Azito', 'Bagnon', 'Batim 1/2/3', 'Béago', 'Bimbresso', 'Bokonisso', 'Centre social', 'Cité Ado (Maca)', 'Cité Verte',
    'Feh Kessé', 'Iboville', 'Issouffou', 'Jean-Folly', 'Kilomètre 17', 'Kouamé', 'Kouassi Koffi', 'Lokodjoro', 'Lubrafrique', 'Nguéssankro',
    'Niangon Attié', 'Niangon-Lokoa', 'Niangon Sud', 'Saint-Pierre', 'Samaké', 'Santé', 'Sicogi', 'Siporex', 'Terminus 27', 'Yaokro', 'Yopougon',
    'Yopougon-Attié', 'Yopougon-Kouté', 'Yopougon Port-Bouet', 'Yopougon-Santé',
  ],
  'Anyama': [
    'Agbayaté', 'Anyama', 'Anyama Ahouabo', 'Anyama-Azaguié', 'Azaguié', 'Azaguié-Ahoua', 'Azaguié Blida', 'Azaguié Makouguié', 'Ebimpe',
    'Ebimpé-N’dotré',
  ],
  'Bingerville': [
    'Belle Aire', 'Bingerville', 'Bingerville village',
  ],
  'Songon': [
    'Songon', 'Songon-Agban', 'Songon-Agban Attié II', 'Songon-Dagbé', 'Songon Gare', 'Songon-Kassemblé', 'Songon-Mbratté', 'Songon-Té',
  ],
  'Brodofoumé': [
    'Brofodoumé',
  ],
  'Grand-Bassam': [
    'Adjouffou', 'Attingué', 'Azuretti', 'Bassam', 'Bonoua', 'France', 'Grand-Bassam', 'Mbonouan',
  ],
};
