export type ColorFamilyId =
  | 'bleu'
  | 'vert'
  | 'rouge'
  | 'rose'
  | 'jaune'
  | 'orange'
  | 'violet'
  | 'marron'
  | 'gris'
  | 'noir'
  | 'blanc'
  | 'beige'
  | 'turquoise'
  | 'or'
  | 'argent'
  | 'bordeaux'
  | 'corail'
  | 'saumon'
  | 'indigo'
  | 'olive'
  | 'kaki'
  | 'magenta'
  | 'menthe'
  | 'lavande'
  | 'terracotta';

export interface ColorEntry {
  id: string;
  hex: string;
  nameFr: string;
  nameEn: string;
  nameEs: string;
  htmlName?: string;
  family: ColorFamilyId;
  aliases?: string[];
  /** Mood/brightness tags for imprecise queries like "pastel", "clair", "foncé", "chaud", "froid" */
  tags?: string[];
}

export interface ColorFamilyDefinition {
  id: ColorFamilyId;
  labelFr: string;
  labelEn: string;
  labelEs: string;
  /** Single-word triggers (normalized lowercase, no accents) that ask for shade clarification */
  triggers: string[];
  /** Curated 12–16 hex codes spanning light to dark */
  shades: string[];
}

export interface MoodFilterDefinition {
  id: string;
  labelFr: string;
  triggers: string[];
  shades: string[];
}

// Tuple compact format: [hex, nameFr, nameEn, nameEs, family, htmlName?, aliases?, tags?]
type RawColorTuple = [
  hex: string,
  nameFr: string,
  nameEn: string,
  nameEs: string,
  family: ColorFamilyId,
  htmlName?: string,
  aliases?: string[],
  tags?: string[]
];

// ALL 148 official CSS/HTML named colors (W3C CSS Color 4)
const CSS_HTML_COLORS: RawColorTuple[] = [
  ['#F0F8FF', 'Bleu Alice', 'Alice Blue', 'Azul Alicia', 'bleu', 'aliceblue', ['glacier très clair', 'bleu pâle glacé'], ['clair', 'pastel', 'froid']],
  ['#FAEBD7', 'Blanc antique', 'Antique White', 'Blanco antiguo', 'blanc', 'antiquewhite', ['blanc cassé chaud', 'parchemin'], ['clair', 'chaud', 'neutre']],
  ['#00FFFF', 'Aqua / Cyan', 'Aqua', 'Aguamarina', 'turquoise', 'aqua', ['cyan', 'cian', 'bleu électrique clair'], ['vif', 'froid']],
  ['#7FFFD4', 'Aigue-marine', 'Aquamarine', 'Aguamarina claro', 'turquoise', 'aquamarine', ['vert d’eau clair', 'eau claire'], ['clair', 'pastel', 'froid']],
  ['#F0FFFF', 'Azur pâle', 'Azure', 'Azur', 'blanc', 'azure', ['bleu givre', 'blanc bleuté'], ['clair', 'froid']],
  ['#F5F5DC', 'Beige', 'Beige', 'Beige', 'beige', 'beige', ['sable clair', 'écru clair', 'lin pâle'], ['clair', 'neutre', 'chaud']],
  ['#FFE4C4', 'Bisque', 'Bisque', 'Bisque', 'beige', 'bisque', ['pêche très clair', 'crème abricot'], ['clair', 'pastel', 'chaud']],
  ['#000000', 'Noir pur', 'Black', 'Negro', 'noir', 'black', ['noir absolu', 'noir profond'], ['fonce', 'sombre', 'neutre']],
  ['#FFEBCD', 'Amande blanchie', 'Blanched Almond', 'Almendra blanqueada', 'beige', 'blanchedalmond', ['crème amande', 'ivoire chaud'], ['clair', 'chaud']],
  ['#0000FF', 'Bleu pur', 'Blue', 'Azul', 'bleu', 'blue', ['bleu primaire', 'bleu vif'], ['vif', 'froid']],
  ['#8A2BE2', 'Bleu violet', 'Blue Violet', 'Azul violeta', 'violet', 'blueviolet', ['violet électrique', 'iris vif'], ['vif', 'froid']],
  ['#A52A2A', 'Brun rouge', 'Brown', 'Marrón', 'marron', 'brown', ['brique foncé', 'marron classique'], ['fonce', 'chaud']],
  ['#DEB887', 'Bois massif', 'Burly Wood', 'Madera clara', 'beige', 'burlywood', ['bois clair', 'camel clair', 'biscuit'], ['chaud', 'neutre']],
  ['#5F9EA0', 'Bleu cadet', 'Cadet Blue', 'Azul cadete', 'bleu', 'cadetblue', ['bleu gris', 'bleu ardoise doux'], ['froid', 'neutre']],
  ['#7FFF00', 'Chartreuse', 'Chartreuse', 'Verde chartreuse', 'vert', 'chartreuse', ['vert néon', 'vert fluo'], ['vif', 'chaud']],
  ['#D2691E', 'Chocolat au lait', 'Chocolate', 'Chocolate', 'marron', 'chocolate', ['caramel foncé', 'cannelle'], ['chaud']],
  ['#FF7F50', 'Corail', 'Coral', 'Coral', 'corail', 'coral', ['orange corail', 'rouge corail doux'], ['vif', 'chaud']],
  ['#6495ED', 'Bleu bleuet', 'Cornflower Blue', 'Azul aciano', 'bleu', 'cornflowerblue', ['bleu pervenche vif', 'bleu ciel soutenu'], ['froid']],
  ['#FFF8DC', 'Soie de maïs', 'Cornsilk', 'Seda de maíz', 'blanc', 'cornsilk', ['crème jaune', 'vanille pâle'], ['clair', 'pastel', 'chaud']],
  ['#DC143C', 'Cramoisi', 'Crimson', 'Carmesí', 'rouge', 'crimson', ['rouge cramoisi', 'rouge carmin vif', 'rouge rubis'], ['vif', 'chaud']],
  ['#00FFFF', 'Cyan', 'Cyan', 'Cian', 'turquoise', 'cyan', ['aqua', 'bleu cyan'], ['vif', 'froid']],
  ['#00008B', 'Bleu foncé', 'Dark Blue', 'Azul oscuro', 'bleu', 'darkblue', ['bleu nuit profond', 'bleu cobalt foncé'], ['fonce', 'sombre', 'froid']],
  ['#008B8B', 'Cyan foncé', 'Dark Cyan', 'Cian oscuro', 'turquoise', 'darkcyan', ['bleu canard', 'bleu pétrole clair'], ['fonce', 'froid']],
  ['#B8860B', 'Or foncé', 'Dark Goldenrod', 'Dorado oscuro', 'or', 'darkgoldenrod', ['bronze doré', 'ocre doré'], ['fonce', 'chaud']],
  ['#A9A9A9', 'Gris foncé HTML', 'Dark Gray', 'Gris oscuro', 'gris', 'darkgray', ['gris moyen', 'gris acier doux'], ['neutre']],
  ['#006400', 'Vert foncé', 'Dark Green', 'Verde oscuro', 'vert', 'darkgreen', ['vert sapin profond', 'vert forêt sombre'], ['fonce', 'sombre', 'froid']],
  ['#A9A9A9', 'Gris foncé (grey)', 'Dark Grey', 'Gris oscuro', 'gris', 'darkgrey', ['gris moyen'], ['neutre']],
  ['#BDB76B', 'Kaki foncé', 'Dark Khaki', 'Caqui oscuro', 'kaki', 'darkkhaki', ['olive clair', 'mousse dorée'], ['chaud', 'neutre']],
  ['#8B008B', 'Magenta foncé', 'Dark Magenta', 'Magenta oscuro', 'magenta', 'darkmagenta', ['prune vif', 'pourpre foncé'], ['fonce', 'chaud']],
  ['#556B2F', 'Olive foncé', 'Dark Olive Green', 'Verde oliva oscuro', 'olive', 'darkolivegreen', ['vert militaire', 'mousse sombre'], ['fonce', 'chaud', 'neutre']],
  ['#FF8C00', 'Orange foncé', 'Dark Orange', 'Naranja oscuro', 'orange', 'darkorange', ['orange mandarine vif', 'orange ambré'], ['vif', 'chaud']],
  ['#9932CC', 'Orchidée foncé', 'Dark Orchid', 'Orquídea oscura', 'violet', 'darkorchid', ['violet améthyste vif', 'mauve profond'], ['vif', 'froid']],
  ['#8B0000', 'Rouge foncé', 'Dark Red', 'Rojo oscuro', 'rouge', 'darkred', ['rouge sang', 'rouge grenat', 'bordeaux vif'], ['fonce', 'sombre', 'chaud']],
  ['#E9967A', 'Saumon foncé', 'Dark Salmon', 'Salmón oscuro', 'saumon', 'darksalmon', ['pêche soutenu', 'terre rosée'], ['chaud', 'pastel']],
  ['#8FBC8F', 'Vert d’eau foncé', 'Dark Sea Green', 'Verde mar oscuro', 'vert', 'darkseagreen', ['vert sauge', 'vert eucalyptus'], ['neutre', 'froid']],
  ['#483D8B', 'Bleu ardoise foncé', 'Dark Slate Blue', 'Azul pizarra oscuro', 'indigo', 'darkslateblue', ['indigo ardoise', 'bleu nuit violacé'], ['fonce', 'sombre', 'froid']],
  ['#2F4F4F', 'Gris ardoise foncé', 'Dark Slate Gray', 'Gris pizarra oscuro', 'gris', 'darkslategray', ['vert anthracite', 'gris pétrole sombre'], ['fonce', 'sombre', 'froid']],
  ['#2F4F4F', 'Gris ardoise foncé (grey)', 'Dark Slate Grey', 'Gris pizarra oscuro', 'gris', 'darkslategrey', ['gris pétrole sombre'], ['fonce', 'sombre', 'froid']],
  ['#00CED1', 'Turquoise foncé', 'Dark Turquoise', 'Turquesa oscuro', 'turquoise', 'darkturquoise', ['lagon vif', 'bleu piscine soutenu'], ['vif', 'froid']],
  ['#9400D3', 'Violet foncé', 'Dark Violet', 'Violeta oscuro', 'violet', 'darkviolet', ['violet royal électrique'], ['vif', 'fonce', 'froid']],
  ['#FF1493', 'Rose profond', 'Deep Pink', 'Rosa intenso', 'rose', 'deeppink', ['rose fuchsia intense', 'rose néon'], ['vif', 'chaud']],
  ['#00BFFF', 'Bleu ciel profond', 'Deep Sky Blue', 'Azul cielo profundo', 'bleu', 'deepskyblue', ['bleu azur vif', 'bleu lagon clair'], ['vif', 'froid']],
  ['#696969', 'Gris tamisé', 'Dim Gray', 'Gris tenue', 'gris', 'dimgray', ['gris souris foncé', 'gris plomb'], ['fonce', 'neutre']],
  ['#696969', 'Gris tamisé (grey)', 'Dim Grey', 'Gris tenue', 'gris', 'dimgrey', ['gris plomb'], ['fonce', 'neutre']],
  ['#1E90FF', 'Bleu Dodger', 'Dodger Blue', 'Azul brillante', 'bleu', 'dodgerblue', ['bleu électrique', 'bleu azur moderne'], ['vif', 'froid']],
  ['#B22222', 'Brique de feu', 'Fire Brick', 'Rojo ladrillo', 'rouge', 'firebrick', ['rouge brique', 'rouge tuile foncé'], ['fonce', 'chaud']],
  ['#FFFAF0', 'Blanc floral', 'Floral White', 'Blanco floral', 'blanc', 'floralwhite', ['blanc crème très clair', 'blanc lait'], ['clair', 'chaud']],
  ['#228B22', 'Vert forêt', 'Forest Green', 'Verde bosque', 'vert', 'forestgreen', ['vert nature', 'vert sapin'], ['fonce', 'froid']],
  ['#FF00FF', 'Fuchsia', 'Fuchsia', 'Fucsia', 'magenta', 'fuchsia', ['magenta', 'rose fluo', 'rose néon'], ['vif', 'chaud']],
  ['#DCDCDC', 'Gris Gainsboro', 'Gainsboro', 'Gris Gainsboro', 'gris', 'gainsboro', ['gris perle clair', 'gris brume'], ['clair', 'neutre']],
  ['#F8F8FF', 'Blanc fantôme', 'Ghost White', 'Blanco fantasma', 'blanc', 'ghostwhite', ['blanc froid', 'blanc lavande pâle'], ['clair', 'froid']],
  ['#FFD700', 'Or pur', 'Gold', 'Dorado', 'or', 'gold', ['jaune or', 'doré', 'or brillant'], ['vif', 'chaud']],
  ['#DAA520', 'Verge d’or', 'Goldenrod', 'Vara de oro', 'or', 'goldenrod', ['jaune moutarde doré', 'miel doré'], ['chaud']],
  ['#808080', 'Gris moyen', 'Gray', 'Gris', 'gris', 'gray', ['gris standard', 'gris neutre'], ['neutre']],
  ['#008000', 'Vert classique', 'Green', 'Verde', 'vert', 'green', ['vert profond', 'vert prairie foncé'], ['fonce', 'froid']],
  ['#ADFF2F', 'Vert jaune', 'Green Yellow', 'Verde amarillo', 'vert', 'greenyellow', ['vert anis vif', 'vert citron clair'], ['vif', 'chaud']],
  ['#808080', 'Gris moyen (grey)', 'Grey', 'Gris', 'gris', 'grey', ['gris neutre'], ['neutre']],
  ['#F0FFF0', 'Miellat', 'Honeydew', 'Verde rocío', 'blanc', 'honeydew', ['blanc menthe', 'vert très pâle'], ['clair', 'pastel', 'froid']],
  ['#FF69B4', 'Rose vif', 'Hot Pink', 'Rosa fuerte', 'rose', 'hotpink', ['rose bonbon vif', 'rose framboise clair'], ['vif', 'chaud']],
  ['#CD5C5C', 'Rouge indien', 'Indian Red', 'Rojo indio', 'rouge', 'indianred', ['rouge terre cuite', 'vieux rouge doux'], ['chaud']],
  ['#4B0082', 'Indigo', 'Indigo', 'Índigo', 'indigo', 'indigo', ['añil', 'violet nuit', 'bleu indigo profond'], ['fonce', 'sombre', 'froid']],
  ['#FFFFF0', 'Ivoire', 'Ivory', 'Marfil', 'blanc', 'ivory', ['blanc ivoire', 'blanc coquille'], ['clair', 'chaud', 'neutre']],
  ['#F0E68C', 'Kaki clair', 'Khaki', 'Caqui claro', 'kaki', 'khaki', ['jaune sable', 'paille doux'], ['clair', 'pastel', 'chaud']],
  ['#E6E6FA', 'Lavande', 'Lavender', 'Lavanda', 'lavande', 'lavender', ['lilas très pâle', 'parme clair'], ['clair', 'pastel', 'froid']],
  ['#FFF0F5', 'Rougeur lavande', 'Lavender Blush', 'Rubor lavanda', 'rose', 'lavenderblush', ['rose très pâle', 'blanc rosé'], ['clair', 'pastel', 'chaud']],
  ['#7CFC00', 'Vert pelouse', 'Lawn Green', 'Verde césped', 'vert', 'lawngreen', ['vert gazon vif'], ['vif', 'chaud']],
  ['#FFFACD', 'Mousseline citron', 'Lemon Chiffon', 'Gasa limón', 'jaune', 'lemonchiffon', ['jaune pastel très clair', 'beurre pâle'], ['clair', 'pastel', 'chaud']],
  ['#ADD8E6', 'Bleu clair', 'Light Blue', 'Azul claro', 'bleu', 'lightblue', ['bleu pastel', 'bleu bébé'], ['clair', 'pastel', 'froid']],
  ['#F08080', 'Corail clair', 'Light Coral', 'Coral claro', 'corail', 'lightcoral', ['rose corail doux', 'saumon rosé'], ['clair', 'pastel', 'chaud']],
  ['#E0FFFF', 'Cyan clair', 'Light Cyan', 'Cian claro', 'turquoise', 'lightcyan', ['bleu glacier', 'eau glacée'], ['clair', 'pastel', 'froid']],
  ['#FAFAD2', 'Or très clair', 'Light Goldenrod Yellow', 'Amarillo dorado claro', 'jaune', 'lightgoldenrodyellow', ['crème citron', 'jaune vanille'], ['clair', 'pastel', 'chaud']],
  ['#D3D3D3', 'Gris clair', 'Light Gray', 'Gris claro', 'gris', 'lightgray', ['gris argenté clair', 'gris nuage'], ['clair', 'neutre']],
  ['#90EE90', 'Vert clair', 'Light Green', 'Verde claro', 'vert', 'lightgreen', ['vert pastel', 'vert tendre'], ['clair', 'pastel', 'froid']],
  ['#D3D3D3', 'Gris clair (grey)', 'Light Grey', 'Gris claro', 'gris', 'lightgrey', ['gris nuage'], ['clair', 'neutre']],
  ['#FFB6C1', 'Rose clair', 'Light Pink', 'Rosa claro', 'rose', 'lightpink', ['rose bébé', 'rose dragée'], ['clair', 'pastel', 'chaud']],
  ['#FFA07A', 'Saumon clair', 'Light Salmon', 'Salmón claro', 'saumon', 'lightsalmon', ['pêche corail', 'abricot rosé'], ['clair', 'pastel', 'chaud']],
  ['#20B2AA', 'Vert mer clair', 'Light Sea Green', 'Verde mar claro', 'turquoise', 'lightseagreen', ['bleu canard clair', 'turquoise océan'], ['froid']],
  ['#87CEFA', 'Bleu ciel clair', 'Light Sky Blue', 'Azul cielo claro', 'bleu', 'lightskyblue', ['bleu azur pastel', 'bleu nuage'], ['clair', 'pastel', 'froid']],
  ['#778899', 'Gris ardoise clair', 'Light Slate Gray', 'Gris pizarra claro', 'gris', 'lightslategray', ['gris bleuté', 'acier doux'], ['froid', 'neutre']],
  ['#778899', 'Gris ardoise clair (grey)', 'Light Slate Grey', 'Gris pizarra claro', 'gris', 'lightslategrey', ['gris bleuté'], ['froid', 'neutre']],
  ['#B0C4DE', 'Bleu acier clair', 'Light Steel Blue', 'Azul acero claro', 'bleu', 'lightsteelblue', ['bleu gris clair', 'bleu brume'], ['clair', 'pastel', 'froid']],
  ['#FFFFE0', 'Jaune clair', 'Light Yellow', 'Amarillo claro', 'jaune', 'lightyellow', ['jaune beurre très clair', 'crème soleil'], ['clair', 'pastel', 'chaud']],
  ['#00FF00', 'Citron vert fluo', 'Lime', 'Lima', 'vert', 'lime', ['vert fluo', 'vert lime pur'], ['vif', 'chaud']],
  ['#32CD32', 'Vert lime', 'Lime Green', 'Verde lima', 'vert', 'limegreen', ['vert pomme vif', 'vert prairie vif'], ['vif', 'chaud']],
  ['#FAF0E6', 'Lin', 'Linen', 'Lino', 'beige', 'linen', ['blanc lin', 'blanc cassé doux'], ['clair', 'chaud', 'neutre']],
  ['#FF00FF', 'Magenta', 'Magenta', 'Magenta', 'magenta', 'magenta', ['fuchsia', 'rose magenta'], ['vif', 'chaud']],
  ['#800000', 'Marron / Bordeaux HTML', 'Maroon', 'Granate', 'bordeaux', 'maroon', ['bordeaux profond', 'rouge vin foncé', 'acajou sombre'], ['fonce', 'sombre', 'chaud']],
  ['#66CDAA', 'Aigue-marine moyen', 'Medium Aquamarine', 'Aguamarina medio', 'menthe', 'mediumaquamarine', ['vert menthe soutenu', 'jade clair'], ['froid']],
  ['#0000CD', 'Bleu moyen', 'Medium Blue', 'Azul medio', 'bleu', 'mediumblue', ['bleu roi vif', 'cobalt pur'], ['vif', 'fonce', 'froid']],
  ['#BA55D3', 'Orchidée moyen', 'Medium Orchid', 'Orquídea medio', 'violet', 'mediumorchid', ['mauve vif', 'parme soutenu'], ['chaud']],
  ['#9370DB', 'Violet moyen', 'Medium Purple', 'Púrpura medio', 'lavande', 'mediumpurple', ['lavande foncé', 'améthyste doux'], ['froid', 'pastel']],
  ['#3CB371', 'Vert mer moyen', 'Medium Sea Green', 'Verde mar medio', 'vert', 'mediumseagreen', ['vert émeraude doux', 'vert jade'], ['froid']],
  ['#7B68EE', 'Bleu ardoise moyen', 'Medium Slate Blue', 'Azul pizarra medio', 'indigo', 'mediumslateblue', ['bleu pervenche soutenu', 'indigo clair'], ['froid']],
  ['#00FA9A', 'Vert printemps moyen', 'Medium Spring Green', 'Verde primavera medio', 'menthe', 'mediumspringgreen', ['menthe électrique', 'vert néon doux'], ['vif', 'froid']],
  ['#48D1CC', 'Turquoise moyen', 'Medium Turquoise', 'Turquesa medio', 'turquoise', 'mediumturquoise', ['lagon clair', 'aqua doux'], ['froid']],
  ['#C71585', 'Violet rouge moyen', 'Medium Violet Red', 'Rojo violeta medio', 'magenta', 'mediumvioletred', ['framboise profond', 'magenta foncé'], ['fonce', 'chaud']],
  ['#191970', 'Bleu minuit', 'Midnight Blue', 'Azul medianoche', 'bleu', 'midnightblue', ['bleu nuit très sombre', 'bleu encre'], ['fonce', 'sombre', 'froid']],
  ['#F5FFFA', 'Crème de menthe', 'Mint Cream', 'Crema de menta', 'menthe', 'mintcream', ['blanc mentholé', 'vert givré'], ['clair', 'pastel', 'froid']],
  ['#FFE4E1', 'Rose brumeux', 'Misty Rose', 'Rosa brumoso', 'rose', 'mistyrose', ['rose poudré très clair', 'pétale'], ['clair', 'pastel', 'chaud']],
  ['#FFE4B5', 'Mocassin', 'Moccasin', 'Mocasín', 'beige', 'moccasin', ['pêche pastel', 'crème dorée'], ['clair', 'pastel', 'chaud']],
  ['#FFDEAD', 'Blanc Navajo', 'Navajo White', 'Blanco navajo', 'beige', 'navajowhite', ['abricot clair', 'sable doré'], ['clair', 'chaud']],
  ['#000080', 'Bleu marine', 'Navy', 'Azul marino', 'bleu', 'navy', ['navy blue', 'marine profond'], ['fonce', 'sombre', 'froid']],
  ['#FDF5E6', 'Vieille dentelle', 'Old Lace', 'Encaje antiguo', 'blanc', 'oldlace', ['blanc dentelle', 'ivoire cassé'], ['clair', 'chaud', 'neutre']],
  ['#808000', 'Olive', 'Olive', 'Oliva', 'olive', 'olive', ['vert olive classique', 'mousse dorée'], ['chaud', 'neutre']],
  ['#6B8E23', 'Olive terne', 'Olive Drab', 'Verde oliva apagado', 'olive', 'olivedrab', ['kaki olive', 'vert mousse'], ['chaud', 'neutre']],
  ['#FFA500', 'Orange', 'Orange', 'Naranja', 'orange', 'orange', ['orange vif', 'mandarine'], ['vif', 'chaud']],
  ['#FF4500', 'Orange rouge', 'Orange Red', 'Rojo anaranjado', 'orange', 'orangered', ['vermillon', 'coquelicot vif', 'orange feu'], ['vif', 'chaud']],
  ['#DA70D6', 'Orchidée', 'Orchid', 'Orquídea', 'violet', 'orchid', ['lilas soutenu', 'mauve rosé'], ['pastel', 'chaud']],
  ['#EEE8AA', 'Or pâle', 'Pale Goldenrod', 'Dorado pálido', 'kaki', 'palegoldenrod', ['jaune paille', 'champagne doux'], ['clair', 'pastel', 'chaud']],
  ['#98FB98', 'Vert pâle', 'Pale Green', 'Verde pálido', 'vert', 'palegreen', ['vert amande clair', 'vert pastel frais'], ['clair', 'pastel', 'froid']],
  ['#AFEEEE', 'Turquoise pâle', 'Pale Turquoise', 'Turquesa pálido', 'turquoise', 'paleturquoise', ['eau pastel', 'bleu glacier doux'], ['clair', 'pastel', 'froid']],
  ['#DB7093', 'Violet rouge pâle', 'Pale Violet Red', 'Rojo violeta pálido', 'rose', 'palevioletred', ['vieux rose soutenu', 'rose bois foncé'], ['chaud', 'pastel']],
  ['#FFEFD5', 'Papaye fouettée', 'Papaya Whip', 'Crema papaya', 'beige', 'papayawhip', ['crème pêche', 'vanille abricot'], ['clair', 'pastel', 'chaud']],
  ['#FFDAB9', 'Pêche', 'Peach Puff', 'Melocotón', 'orange', 'peachpuff', ['orange pastel', 'pêche doux'], ['clair', 'pastel', 'chaud']],
  ['#CD853F', 'Pérou / Ocre cuir', 'Peru', 'Perú', 'marron', 'peru', ['caramel', 'cuir naturel', 'terre ocre'], ['chaud']],
  ['#FFC0CB', 'Rose classique', 'Pink', 'Rosa', 'rose', 'pink', ['rose bonbon', 'rose pastel'], ['clair', 'pastel', 'chaud']],
  ['#DDA0DD', 'Prune clair', 'Plum', 'Ciruela claro', 'violet', 'plum', ['lilas rosé', 'parme doux'], ['clair', 'pastel', 'chaud']],
  ['#B0E0E6', 'Bleu poudré', 'Powder Blue', 'Azul empolvado', 'bleu', 'powderblue', ['bleu pastel doux', 'bleu layette'], ['clair', 'pastel', 'froid']],
  ['#800080', 'Violet / Pourpre', 'Purple', 'Púrpura', 'violet', 'purple', ['morado', 'pourpre classique'], ['fonce', 'froid']],
  ['#663399', 'Violet Rebecca', 'Rebecca Purple', 'Púrpura Rebecca', 'violet', 'rebeccapurple', ['violet profond élégant', 'améthyste sombre'], ['fonce', 'froid']],
  ['#FF0000', 'Rouge pur', 'Red', 'Rojo', 'rouge', 'red', ['rouge vif', 'rouge primaire'], ['vif', 'chaud']],
  ['#BC8F8F', 'Brun rosé', 'Rosy Brown', 'Marrón rosado', 'marron', 'rosybrown', ['bois de rose', 'taupe rosé'], ['pastel', 'neutre', 'chaud']],
  ['#4169E1', 'Bleu roi', 'Royal Blue', 'Azul real', 'bleu', 'royalblue', ['bleu royal', 'cobalt vibrant'], ['vif', 'froid']],
  ['#8B4513', 'Brun selle', 'Saddle Brown', 'Marrón silla', 'marron', 'saddlebrown', ['cuir foncé', 'marron acajou', 'châtaigne'], ['fonce', 'chaud']],
  ['#FA8072', 'Saumon', 'Salmon', 'Salmón', 'saumon', 'salmon', ['rose saumon', 'corail rosé'], ['chaud', 'pastel']],
  ['#F4A460', 'Brun sableux', 'Sandy Brown', 'Marrón arena', 'orange', 'sandybrown', ['sable cuivré', 'abricot doré'], ['chaud']],
  ['#2E8B57', 'Vert mer', 'Sea Green', 'Verde mar', 'vert', 'seagreen', ['vert émeraude', 'vert sapin doux'], ['froid']],
  ['#FFF5EE', 'Coquillage', 'Seashell', 'Concha', 'blanc', 'seashell', ['blanc rosé très doux', 'nacre'], ['clair', 'chaud']],
  ['#A0522D', 'Terre de Sienne', 'Sienna', 'Siena', 'terracotta', 'sienna', ['terracotta foncé', 'rouille brun', 'argile brûlée'], ['fonce', 'chaud']],
  ['#C0C0C0', 'Argent', 'Silver', 'Plateado', 'argent', 'silver', ['gris argenté', 'argenté', 'gris clair métallique'], ['clair', 'neutre']],
  ['#87CEEB', 'Bleu ciel', 'Sky Blue', 'Azul cielo', 'bleu', 'skyblue', ['bleu azur clair', 'bleu beau temps'], ['clair', 'pastel', 'froid']],
  ['#6A5ACD', 'Bleu ardoise', 'Slate Blue', 'Azul pizarra', 'indigo', 'slateblue', ['bleu lavande foncé', 'indigo doux'], ['froid']],
  ['#708090', 'Gris ardoise', 'Slate Gray', 'Gris pizarra', 'gris', 'slategray', ['gris acier bleuté', 'ardoise'], ['froid', 'neutre']],
  ['#708090', 'Gris ardoise (grey)', 'Slate Grey', 'Gris pizarra', 'gris', 'slategrey', ['ardoise'], ['froid', 'neutre']],
  ['#FFFAFA', 'Blanc neige', 'Snow', 'Nieve', 'blanc', 'snow', ['blanc pur doux', 'neige fraîche'], ['clair', 'neutre']],
  ['#00FF7F', 'Vert printemps', 'Spring Green', 'Verde primavera', 'menthe', 'springgreen', ['vert menthe vif', 'émeraude électrique'], ['vif', 'froid']],
  ['#4682B4', 'Bleu acier', 'Steel Blue', 'Azul acero', 'bleu', 'steelblue', ['bleu denim', 'bleu océan doux'], ['froid']],
  ['#D2B48C', 'Beige hâlé / Tan', 'Tan', 'Bronceado', 'beige', 'tan', ['camel', 'sable chaud', 'ficelle'], ['chaud', 'neutre']],
  ['#008080', 'Sarcelle / Bleu canard', 'Teal', 'Verde azulado', 'turquoise', 'teal', ['bleu canard profond', 'pétrole', 'vert océan sombre'], ['fonce', 'froid']],
  ['#D8BFD8', 'Chardon', 'Thistle', 'Cardo', 'lavande', 'thistle', ['parme pâle', 'lilas gris'], ['clair', 'pastel', 'froid']],
  ['#FF6347', 'Tomate', 'Tomato', 'Tomate', 'rouge', 'tomato', ['rouge orangé', 'rouge coquelicot doux'], ['vif', 'chaud']],
  ['#40E0D0', 'Turquoise', 'Turquoise', 'Turquesa', 'turquoise', 'turquoise', ['bleu turquoise', 'lagon'], ['vif', 'froid']],
  ['#EE82EE', 'Violet clair', 'Violet', 'Violeta', 'violet', 'violet', ['lilas vif', 'orchidées'], ['pastel', 'chaud']],
  ['#F5DEB3', 'Blé', 'Wheat', 'Trigo', 'beige', 'wheat', ['beige doré', 'champagne clair', 'avoine'], ['clair', 'pastel', 'chaud']],
  ['#FFFFFF', 'Blanc pur', 'White', 'Blanco', 'blanc', 'white', ['blanc absolu', 'blanc papier'], ['clair', 'neutre']],
  ['#F5F5F5', 'Blanc fumée', 'White Smoke', 'Humo blanco', 'blanc', 'whitesmoke', ['blanc cassé neutre', 'gris très très clair'], ['clair', 'neutre']],
  ['#FFFF00', 'Jaune pur', 'Yellow', 'Amarillo', 'jaune', 'yellow', ['jaune primaire', 'jaune citron vif'], ['vif', 'chaud']],
  ['#9ACD32', 'Vert jaune doux', 'Yellow Green', 'Verde amarillento', 'olive', 'yellowgreen', ['vert anis', 'vert pomme doux'], ['chaud']],
];

// Extended curated French / English / Spanish palette (design, nature, dark reading themes, JW-friendly accents)
const EXTENDED_COLORS: RawColorTuple[] = [
  // Bleus
  ['#007FFF', 'Bleu azur', 'Azure Blue', 'Azul azur', 'bleu', undefined, ['azur', 'bleu azur vif'], ['vif', 'froid']],
  ['#120A8F', 'Bleu outremer', 'Ultramarine', 'Azul ultramar', 'bleu', undefined, ['outremer', 'bleu intense'], ['fonce', 'froid']],
  ['#007BA7', 'Bleu céruléen', 'Cerulean Blue', 'Azul cerúleo', 'bleu', undefined, ['ceruleen', 'bleu ciel soutenu'], ['froid']],
  ['#ACE1AF', 'Vert céladon', 'Celadon Green', 'Verde celadón', 'vert', undefined, ['celadon', 'vert doux gris'], ['clair', 'pastel', 'froid']],
  ['#93C572', 'Vert pistache', 'Pistachio Green', 'Verde pistacho', 'vert', undefined, ['pistache', 'vert tendre'], ['clair', 'chaud']],
  ['#C60800', 'Rouge ponceau', 'Poppy Scarlet', 'Rojo amapola intenso', 'rouge', undefined, ['ponceau', 'écarlate'], ['vif', 'chaud']],
  ['#B8B4AC', 'Gris tourterelle', 'Dove Gray', 'Gris tórtola', 'gris', undefined, ['tourterelle', 'gris doux chaud'], ['clair', 'neutre']],
  ['#F2F0E6', 'Blanc albâtre', 'Alabaster White', 'Blanco alabastro', 'blanc', undefined, ['albatre', 'blanc doux chaud'], ['clair', 'neutre', 'chaud']],
  ['#E0F2FE', 'Bleu glacier', 'Ice Blue', 'Azul hielo', 'bleu', undefined, ['bleu très pâle', 'givre'], ['clair', 'pastel', 'froid']],
  ['#DBEAFE', 'Bleu layette', 'Baby Blue', 'Azul bebé', 'bleu', undefined, ['bleu nuage clair'], ['clair', 'pastel', 'froid']],
  ['#93C5FD', 'Bleu horizon', 'Horizon Blue', 'Azul horizonte', 'bleu', undefined, ['bleu pastel doux'], ['clair', 'pastel', 'froid']],
  ['#60A5FA', 'Bleu saphir clair', 'Bright Sky Blue', 'Azul cielo vibrante', 'bleu', undefined, ['bleu azur'], ['froid']],
  ['#3B82F6', 'Bleu électrique doux', 'Vibrant Blue', 'Azul vibrante', 'bleu', undefined, ['bleu moderne', 'bleu bouton'], ['vif', 'froid']],
  ['#2563EB', 'Bleu cobalt', 'Cobalt Blue', 'Azul cobalto', 'bleu', undefined, ['bleu roi moderne', 'bleu intense'], ['vif', 'froid']],
  ['#4A70B5', 'Bleu étude', 'Study Blue', 'Azul estudio', 'bleu', undefined, ['bleu denim classique', 'bleu océan'], ['froid', 'neutre']],
  ['#0284C7', 'Bleu océan', 'Ocean Blue', 'Azul océano', 'bleu', undefined, ['bleu mer', 'bleu azur profond'], ['froid']],
  ['#0F52BA', 'Bleu saphir', 'Sapphire Blue', 'Azul zafiro', 'bleu', undefined, ['saphir royal'], ['fonce', 'froid']],
  ['#1E3A8A', 'Bleu nuit royal', 'Deep Navy', 'Azul marino intenso', 'bleu', undefined, ['bleu profond'], ['fonce', 'sombre', 'froid']],
  ['#0F172A', 'Bleu ardoise nuit', 'Midnight Slate', 'Pizarra medianoche', 'bleu', undefined, ['bleu noir', 'fond sombre bleu'], ['fonce', 'sombre', 'froid']],
  ['#0B192C', 'Bleu abysse', 'Abyss Blue', 'Azul abismo', 'bleu', undefined, ['bleu océan nuit'], ['fonce', 'sombre', 'froid']],
  ['#1D4ED8', 'Bleu France', 'French Blue', 'Azul Francia', 'bleu', undefined, ['bleu drapeau'], ['vif', 'froid']],
  ['#38BDF8', 'Bleu lagon clair', 'Lagoon Sky', 'Azul laguna claro', 'bleu', undefined, ['bleu piscine'], ['clair', 'vif', 'froid']],
  ['#264653', 'Bleu pétrole', 'Petrol Blue', 'Azul petróleo', 'bleu', undefined, ['bleu canard sombre', 'sarcelle foncé'], ['fonce', 'sombre', 'froid']],

  // Verts
  ['#ECFDF5', 'Vert rosée', 'Dew Green', 'Verde rocío claro', 'vert', undefined, ['blanc vert très pâle'], ['clair', 'pastel', 'froid']],
  ['#D1FAE5', 'Vert menthe pastel', 'Pastel Mint', 'Menta pastel', 'menthe', undefined, ['vert eau doux'], ['clair', 'pastel', 'froid']],
  ['#A7F3D0', 'Vert amande', 'Almond Green', 'Verde almendra', 'menthe', undefined, ['vert pastel frais'], ['clair', 'pastel', 'froid']],
  ['#86EFAC', 'Vert printemps doux', 'Soft Spring Green', 'Verde primavera suave', 'vert', undefined, ['vert tendre'], ['clair', 'pastel', 'froid']],
  ['#50C878', 'Vert émeraude', 'Emerald Green', 'Verde esmeralda', 'vert', undefined, ['émeraude'], ['vif', 'froid']],
  ['#10B981', 'Vert jade vif', 'Jade Emerald', 'Verde jade', 'vert', undefined, ['jade moderne'], ['vif', 'froid']],
  ['#00A86B', 'Vert jade', 'Jade', 'Jade', 'vert', undefined, ['jade impérial'], ['froid']],
  ['#84A98C', 'Vert sauge doux', 'Sage Green', 'Verde salvia', 'vert', undefined, ['sauge', 'vert eucalyptus doux'], ['pastel', 'neutre', 'froid']],
  ['#52796F', 'Vert eucalyptus', 'Eucalyptus', 'Eucalipto', 'vert', undefined, ['vert gris'], ['neutre', 'froid']],
  ['#4D7C0F', 'Vert mousse', 'Moss Green', 'Verde musgo', 'olive', undefined, ['mousse forêt'], ['fonce', 'chaud']],
  ['#15803D', 'Vert trèfle', 'Clover Green', 'Verde trébol', 'vert', undefined, ['vert prairie'], ['fonce', 'froid']],
  ['#1B4332', 'Vert sapin', 'Pine Green', 'Verde pino', 'vert', undefined, ['vert bouteille', 'vert forêt sombre'], ['fonce', 'sombre', 'froid']],
  ['#094235', 'Vert bouteille', 'Bottle Green', 'Verde botella', 'vert', undefined, ['vert profond élégant'], ['fonce', 'sombre', 'froid']],
  ['#94B447', 'Vert pomme', 'Apple Green', 'Verde manzana', 'vert', undefined, ['vert anis doux'], ['chaud']],
  ['#B5E61D', 'Vert anis', 'Anise Green', 'Verde anís', 'vert', undefined, ['vert chartreuse doux'], ['vif', 'chaud']],
  ['#0A1F18', 'Vert nuit', 'Night Forest', 'Verde noche', 'vert', undefined, ['fond sombre vert'], ['fonce', 'sombre', 'froid']],

  // Rouges & Bordeaux
  ['#FEE2E2', 'Rouge poudré très clair', 'Blush Red', 'Rojo empolvado', 'rouge', undefined, ['rose rouge pâle'], ['clair', 'pastel', 'chaud']],
  ['#FCA5A5', 'Rouge pastel', 'Pastel Red', 'Rojo pastel', 'rouge', undefined, ['corail rosé clair'], ['clair', 'pastel', 'chaud']],
  ['#F87171', 'Rouge fraise clair', 'Strawberry Light', 'Fresa claro', 'rouge', undefined, ['rouge doux'], ['chaud']],
  ['#EF4444', 'Rouge coquelicot', 'Poppy Red', 'Rojo amapola', 'rouge', undefined, ['rouge vif moderne'], ['vif', 'chaud']],
  ['#E34234', 'Rouge vermillon', 'Vermilion', 'Bermellón', 'rouge', undefined, ['vermillon'], ['vif', 'chaud']],
  ['#DE3163', 'Rouge cerise', 'Cherry Red', 'Rojo cereza', 'rouge', undefined, ['cerise vif'], ['vif', 'chaud']],
  ['#9B111E', 'Rouge rubis', 'Ruby Red', 'Rojo rubí', 'rouge', undefined, ['rubis profond'], ['fonce', 'chaud']],
  ['#960018', 'Rouge carmin', 'Carmine', 'Carmín', 'rouge', undefined, ['carmin profond'], ['fonce', 'chaud']],
  ['#991B1B', 'Rouge sang', 'Blood Red', 'Rojo sangre', 'rouge', undefined, ['rouge sombre'], ['fonce', 'sombre', 'chaud']],
  ['#6D071A', 'Bordeaux', 'Burgundy', 'Burdeos', 'bordeaux', undefined, ['rouge bordeaux', 'vin rouge', 'bordeaux classique'], ['fonce', 'sombre', 'chaud']],
  ['#722F37', 'Lie de vin', 'Wine Red', 'Vino tinto', 'bordeaux', undefined, ['rouge vin', 'bordeaux doux'], ['fonce', 'sombre', 'chaud']],
  ['#58111A', 'Grenat profond', 'Garnet', 'Granate profundo', 'bordeaux', undefined, ['rouge grenat sombre'], ['fonce', 'sombre', 'chaud']],
  ['#4A0404', 'Bordeaux nuit', 'Dark Burgundy', 'Burdeos oscuro', 'bordeaux', undefined, ['fond sombre bordeaux'], ['fonce', 'sombre', 'chaud']],
  ['#B83B5E', 'Rouge framboise', 'Raspberry', 'Frambuesa', 'rose', undefined, ['framboise'], ['chaud']],

  // Roses
  ['#FCE7F3', 'Rose pétale', 'Petal Pink', 'Rosa pétalo', 'rose', undefined, ['rose très doux'], ['clair', 'pastel', 'chaud']],
  ['#FBCFE8', 'Rose dragée', 'Sugar Almond Pink', 'Rosa dulce', 'rose', undefined, ['rose pastel clair'], ['clair', 'pastel', 'chaud']],
  ['#F9A8D4', 'Rose poudré', 'Powder Pink', 'Rosa empolvado', 'rose', undefined, ['rose poudré doux'], ['clair', 'pastel', 'chaud']],
  ['#F472B6', 'Rose bonbon', 'Candy Pink', 'Rosa chicle', 'rose', undefined, ['bubblegum', 'rose vif doux'], ['vif', 'chaud']],
  ['#EC4899', 'Rose magenta vif', 'Bright Pink', 'Rosa brillante', 'rose', undefined, ['rose moderne'], ['vif', 'chaud']],
  ['#C08081', 'Vieux rose', 'Dusty Rose', 'Rosa antiguo', 'rose', undefined, ['rose ancien', 'rose poudré foncé'], ['pastel', 'neutre', 'chaud']],
  ['#9E4770', 'Rose bois de rose', 'Rosewood', 'Palo de rosa', 'rose', undefined, ['bois de rose foncé'], ['fonce', 'chaud']],
  ['#831843', 'Rose prune profond', 'Berry Pink', 'Rosa mora', 'magenta', undefined, ['framboise sombre'], ['fonce', 'sombre', 'chaud']],

  // Jaunes & Ors
  ['#FEF9C3', 'Jaune beurre', 'Butter Yellow', 'Amarillo mantequilla', 'jaune', undefined, ['jaune très doux', 'crème citron'], ['clair', 'pastel', 'chaud']],
  ['#FEF08A', 'Jaune pastel', 'Pastel Yellow', 'Amarillo pastel', 'jaune', undefined, ['jaune tendre'], ['clair', 'pastel', 'chaud']],
  ['#FDE047', 'Jaune canari', 'Canary Yellow', 'Amarillo canario', 'jaune', undefined, ['jaune citron'], ['vif', 'chaud']],
  ['#FACC15', 'Jaune soleil', 'Sun Yellow', 'Amarillo sol', 'jaune', undefined, ['jaune éclatant'], ['vif', 'chaud']],
  ['#F4C430', 'Jaune safran', 'Saffron', 'Azafrán', 'jaune', undefined, ['safran'], ['vif', 'chaud']],
  ['#FFBF00', 'Ambre', 'Amber', 'Ámbar', 'jaune', undefined, ['jaune ambre', 'miel brillant'], ['vif', 'chaud']],
  ['#EAB308', 'Jaune miel', 'Honey Yellow', 'Amarillo miel', 'or', undefined, ['miel'], ['chaud']],
  ['#CA8A04', 'Jaune moutarde', 'Mustard Yellow', 'Mostaza', 'or', undefined, ['moutarde'], ['chaud']],
  ['#CC9900', 'Ocre jaune', 'Yellow Ochre', 'Ocre amarillo', 'or', undefined, ['ocre doré'], ['chaud']],
  ['#854D0E', 'Bronze doré sombre', 'Dark Bronze', 'Bronce oscuro', 'or', undefined, ['or antique foncé'], ['fonce', 'chaud']],

  // Oranges & Terracotta
  ['#FFF7ED', 'Crème abricot', 'Apricot Cream', 'Crema albaricoque', 'orange', undefined, ['orange très pâle'], ['clair', 'pastel', 'chaud']],
  ['#FFEDD5', 'Pêche clair', 'Soft Peach', 'Melocotón suave', 'orange', undefined, ['abricot très clair'], ['clair', 'pastel', 'chaud']],
  ['#FED7AA', 'Abricot pastel', 'Pastel Apricot', 'Albaricoque pastel', 'orange', undefined, ['orange pastel'], ['clair', 'pastel', 'chaud']],
  ['#FDBA74', 'Orange melon', 'Melon Orange', 'Naranja melón', 'orange', undefined, ['abricot doux'], ['clair', 'pastel', 'chaud']],
  ['#FB923C', 'Mandarine', 'Tangerine', 'Mandarina', 'orange', undefined, ['orange mandarine'], ['vif', 'chaud']],
  ['#F97316', 'Orange vif moderne', 'Bright Orange', 'Naranja brillante', 'orange', undefined, ['orange citrouille'], ['vif', 'chaud']],
  ['#EA580C', 'Orange citrouille', 'Pumpkin', 'Calabaza', 'orange', undefined, ['orange profond'], ['vif', 'chaud']],
  ['#CC5500', 'Orange brûlé', 'Burnt Orange', 'Naranja quemado', 'orange', undefined, ['orange rouille'], ['fonce', 'chaud']],
  ['#E2725B', 'Terracotta', 'Terracotta', 'Terracota', 'terracotta', undefined, ['terre cuite', 'argile'], ['chaud']],
  ['#B87333', 'Cuivre', 'Copper', 'Cobre', 'terracotta', undefined, ['cuivré', 'bronze clair'], ['chaud']],
  ['#B7410E', 'Rouille', 'Rust', 'Óxido', 'terracotta', undefined, ['rouge rouille'], ['fonce', 'chaud']],
  ['#7C2D12', 'Acajou brûlé', 'Dark Rust', 'Óxido oscuro', 'terracotta', undefined, ['brique sombre'], ['fonce', 'sombre', 'chaud']],

  // Violets & Lavandes
  ['#F3E8FF', 'Lilas très pâle', 'Soft Lilac', 'Lila muy pálido', 'lavande', undefined, ['blanc violet'], ['clair', 'pastel', 'froid']],
  ['#DDD6FE', 'Parme clair', 'Soft Periwinkle', 'Malva claro', 'lavande', undefined, ['lavande doux'], ['clair', 'pastel', 'froid']],
  ['#C8A2C8', 'Lilas', 'Lilac', 'Lila', 'lavande', undefined, ['mauve doux'], ['clair', 'pastel', 'froid']],
  ['#C084FC', 'Violet pastel', 'Pastel Purple', 'Morado pastel', 'violet', undefined, ['parme vif'], ['pastel', 'froid']],
  ['#A855F7', 'Violet améthyste', 'Amethyst', 'Amatista', 'violet', undefined, ['améthyste'], ['vif', 'froid']],
  ['#9333EA', 'Violet électrique', 'Electric Violet', 'Violeta eléctrico', 'violet', undefined, ['violet vif'], ['vif', 'froid']],
  ['#7C3AED', 'Violet royal', 'Royal Purple', 'Púrpura real', 'violet', undefined, ['violet moderne'], ['vif', 'froid']],
  ['#6D28D9', 'Violet profond', 'Deep Violet', 'Violeta profundo', 'violet', undefined, ['iris foncé'], ['fonce', 'froid']],
  ['#581C87', 'Prune', 'Deep Plum', 'Ciruela', 'violet', undefined, ['violet prune'], ['fonce', 'sombre', 'froid']],
  ['#4A044E', 'Aubergine', 'Eggplant', 'Berenjena', 'violet', undefined, ['aubergine foncé', 'fond sombre violet'], ['fonce', 'sombre', 'froid']],
  ['#1E1B4B', 'Indigo nuit', 'Night Indigo', 'Índigo noche', 'indigo', undefined, ['fond sombre indigo'], ['fonce', 'sombre', 'froid']],

  // Marrons / Bruns / Neutres chauds
  ['#EDE0D4', 'Beige avoine', 'Oatmeal', 'Avena', 'beige', undefined, ['lin doux', 'ficelle clair'], ['clair', 'chaud', 'neutre']],
  ['#F5F5F0', 'Blanc cassé doux', 'Soft Off-White', 'Blanco roto suave', 'blanc', undefined, ['papier doux', 'blanc crème lecture'], ['clair', 'neutre', 'chaud']],
  ['#F7E7CE', 'Champagne', 'Champagne', 'Champán', 'beige', undefined, ['beige doré clair'], ['clair', 'pastel', 'chaud']],
  ['#E6D5B8', 'Sable clair', 'Sand', 'Arena', 'beige', undefined, ['beige sable', 'dune'], ['clair', 'chaud', 'neutre']],
  ['#C19A6B', 'Camel', 'Camel', 'Camello', 'beige', undefined, ['chameau', 'cuir clair'], ['chaud', 'neutre']],
  ['#C68642', 'Caramel', 'Caramel', 'Caramelo', 'marron', undefined, ['caramel doré'], ['chaud']],
  ['#B5651D', 'Marron noisette', 'Hazelnut', 'Avellana', 'marron', undefined, ['noisette'], ['chaud']],
  ['#8B7D6B', 'Taupe', 'Taupe', 'Topo', 'marron', undefined, ['gris taupe', 'brun gris'], ['neutre', 'chaud']],
  ['#6F4E37', 'Café', 'Coffee', 'Café', 'marron', undefined, ['brun café', 'café crème foncé'], ['fonce', 'chaud']],
  ['#5C4033', 'Chocolat noir', 'Dark Chocolate', 'Chocolate oscuro', 'marron', undefined, ['cacao foncé', 'brun foncé'], ['fonce', 'sombre', 'chaud']],
  ['#4E342E', 'Moka', 'Mocha', 'Moca', 'marron', undefined, ['brun moka', 'expresso doux'], ['fonce', 'sombre', 'chaud']],
  ['#3C280D', 'Expresso', 'Espresso', 'Expreso', 'marron', undefined, ['café noir', 'brun très foncé'], ['fonce', 'sombre', 'chaud']],
  ['#673147', 'Marron glacé prune', 'Glazed Chestnut', 'Castaño glacé', 'bordeaux', undefined, ['acajou violacé'], ['fonce', 'chaud']],
  ['#5A5A40', 'Olive lecture', 'Reading Olive', 'Oliva lectura', 'olive', undefined, ['vert olive doux', 'vert kaki classique'], ['fonce', 'chaud', 'neutre']],

  // Gris, Noirs & Blancs subtils
  ['#FAFAFA', 'Blanc coton', 'Cotton White', 'Blanco algodón', 'blanc', undefined, ['blanc très clair'], ['clair', 'neutre']],
  ['#F4F4F5', 'Gris perle très clair', 'Pearl White', 'Blanco perla', 'blanc', undefined, ['gris nuage pâle'], ['clair', 'neutre']],
  ['#E4E4E7', 'Gris galet clair', 'Pebble Gray', 'Gris guijarro claro', 'gris', undefined, ['gris clair moderne'], ['clair', 'neutre']],
  ['#CBD5E1', 'Gris acier très clair', 'Cool Mist', 'Bruma fría', 'gris', undefined, ['gris bleu clair'], ['clair', 'froid', 'neutre']],
  ['#9CA3AF', 'Gris cendre', 'Ash Gray', 'Gris ceniza', 'gris', undefined, ['gris souris clair'], ['neutre']],
  ['#6B7280', 'Gris souris', 'Mouse Gray', 'Gris ratón', 'gris', undefined, ['gris béton'], ['neutre']],
  ['#52525B', 'Gris graphite', 'Graphite', 'Grafito', 'gris', undefined, ['gris métal foncé'], ['fonce', 'neutre']],
  ['#3F3F46', 'Gris charbon clair', 'Light Charcoal', 'Carbón claro', 'gris', undefined, ['gris zinc foncé'], ['fonce', 'neutre']],
  ['#334155', 'Ardoise profonde', 'Deep Slate', 'Pizarra profunda', 'gris', undefined, ['gris bleuté foncé'], ['fonce', 'sombre', 'froid']],
  ['#27272A', 'Anthracite', 'Anthracite', 'Antracita', 'gris', undefined, ['gris anthracite', 'gris marengo'], ['fonce', 'sombre', 'neutre']],
  ['#18181B', 'Noir doux', 'Soft Black', 'Negro suave', 'noir', undefined, ['charbon', 'zinc noir'], ['fonce', 'sombre', 'neutre']],
  ['#121212', 'Noir mat', 'Matte Black', 'Negro mate', 'noir', undefined, ['noir écran sombre'], ['fonce', 'sombre', 'neutre']],
  ['#09090B', 'Noir obsidienne', 'Obsidian Black', 'Negro obsidiana', 'noir', undefined, ['noir profond moderne', 'fond noir'], ['fonce', 'sombre', 'neutre']],
  ['#050505', 'Noir jais', 'Jet Black', 'Negro azabache', 'noir', undefined, ['ébène', 'carbone'], ['fonce', 'sombre', 'neutre']],

  // Turquoises / Cyans / Menthes complémentaires
  ['#CCFBF1', 'Vert d’eau pastel', 'Soft Aqua', 'Agua suave', 'turquoise', undefined, ['turquoise très clair'], ['clair', 'pastel', 'froid']],
  ['#5EEAD4', 'Menthe lagon', 'Lagoon Mint', 'Menta laguna', 'menthe', undefined, ['vert eau vif'], ['clair', 'vif', 'froid']],
  ['#14B8A6', 'Turquoise océan', 'Ocean Teal', 'Turquesa océano', 'turquoise', undefined, ['bleu vert vif'], ['vif', 'froid']],
  ['#0D9488', 'Bleu canard doux', 'Soft Teal', 'Verde azulado suave', 'turquoise', undefined, ['sarcelle moderne'], ['froid']],
  ['#115E59', 'Vert pétrole profond', 'Deep Petrol', 'Petróleo profundo', 'turquoise', undefined, ['canard sombre'], ['fonce', 'sombre', 'froid']],
  ['#134E4A', 'Sarcelle nuit', 'Night Teal', 'Turquesa noche', 'turquoise', undefined, ['fond sombre turquoise'], ['fonce', 'sombre', 'froid']],
];

function buildCatalog(): ColorEntry[] {
  const entries: ColorEntry[] = [];
  const seenKey = new Set<string>();

  const pushTuple = (t: RawColorTuple, prefix: string, idx: number) => {
    const [hexRaw, nameFr, nameEn, nameEs, family, htmlName, aliases, tags] = t;
    const hex = hexRaw.toUpperCase();
    const dedupKey = htmlName ? `html:${htmlName}` : `ext:${hex}:${nameFr.toLowerCase()}`;
    if (seenKey.has(dedupKey)) return;
    seenKey.add(dedupKey);
    entries.push({
      id: htmlName ? `css_${htmlName}` : `${prefix}_${idx}_${hex.slice(1)}`,
      hex,
      nameFr,
      nameEn,
      nameEs,
      htmlName,
      family,
      aliases,
      tags,
    });
  };

  CSS_HTML_COLORS.forEach((t, idx) => pushTuple(t, 'css', idx));
  EXTENDED_COLORS.forEach((t, idx) => pushTuple(t, 'ext', idx));

  return entries;
}

export const COLOR_CATALOG: ColorEntry[] = buildCatalog();

// 25 broad color families (each mapped to 12–16 curated shades spanning light to dark)
export const COLOR_FAMILIES: ColorFamilyDefinition[] = [
  {
    id: 'bleu',
    labelFr: 'bleu',
    labelEn: 'blue',
    labelEs: 'azul',
    triggers: ['bleu', 'bleue', 'bleus', 'blue', 'azul', 'azules'],
    shades: ['#F0F8FF', '#E0F2FE', '#DBEAFE', '#ADD8E6', '#B0E0E6', '#87CEEB', '#6495ED', '#38BDF8', '#4A70B5', '#3B82F6', '#2563EB', '#4169E1', '#0284C7', '#0F52BA', '#1E3A8A', '#000080', '#191970'].slice(0, 16),
  },
  {
    id: 'vert',
    labelFr: 'vert',
    labelEn: 'green',
    labelEs: 'verde',
    triggers: ['vert', 'verte', 'verts', 'green', 'verde', 'verdes'],
    shades: ['#ECFDF5', '#D1FAE5', '#A7F3D0', '#98FB98', '#86EFAC', '#94B447', '#84A98C', '#50C878', '#10B981', '#32CD32', '#2E8B57', '#228B22', '#15803D', '#006400', '#1B4332', '#094235'],
  },
  {
    id: 'rouge',
    labelFr: 'rouge',
    labelEn: 'red',
    labelEs: 'rojo',
    triggers: ['rouge', 'rouges', 'red', 'rojo', 'roja', 'rojos'],
    shades: ['#FEE2E2', '#FCA5A5', '#F87171', '#CD5C5C', '#FF6347', '#EF4444', '#E34234', '#FF0000', '#DE3163', '#DC143C', '#B22222', '#9B111E', '#960018', '#8B0000', '#6D071A'],
  },
  {
    id: 'rose',
    labelFr: 'rose',
    labelEn: 'pink',
    labelEs: 'rosa',
    triggers: ['rose', 'roses', 'pink', 'rosa', 'rosas'],
    shades: ['#FFF0F5', '#FCE7F3', '#FFE4E1', '#FBCFE8', '#FFC0CB', '#FFB6C1', '#F9A8D4', '#C08081', '#F472B6', '#FF69B4', '#EC4899', '#DB7093', '#B83B5E', '#FF1493', '#9E4770', '#831843'],
  },
  {
    id: 'jaune',
    labelFr: 'jaune',
    labelEn: 'yellow',
    labelEs: 'amarillo',
    triggers: ['jaune', 'jaunes', 'yellow', 'amarillo', 'amarilla'],
    shades: ['#FFFFE0', '#FFFACD', '#FEF9C3', '#FAFAD2', '#FEF08A', '#EEE8AA', '#FDE047', '#FFFF00', '#FACC15', '#F4C430', '#FFD700', '#FFBF00', '#EAB308', '#CA8A04'],
  },
  {
    id: 'orange',
    labelFr: 'orange',
    labelEn: 'orange',
    labelEs: 'naranja',
    triggers: ['orange', 'oranges', 'naranja', 'naranjas', 'anaranjado'],
    shades: ['#FFF7ED', '#FFEDD5', '#FFDAB9', '#FED7AA', '#FDBA74', '#FFA07A', '#F4A460', '#FB923C', '#FFA500', '#F97316', '#FF8C00', '#EA580C', '#FF4500', '#CC5500'],
  },
  {
    id: 'violet',
    labelFr: 'violet',
    labelEn: 'purple',
    labelEs: 'violeta / morado',
    triggers: ['violet', 'violette', 'violets', 'purple', 'morado', 'violeta', 'pourpre', 'mauve', 'purpura'],
    shades: ['#F3E8FF', '#E6E6FA', '#DDD6FE', '#D8BFD8', '#C8A2C8', '#DDA0DD', '#EE82EE', '#C084FC', '#DA70D6', '#9370DB', '#A855F7', '#9333EA', '#7C3AED', '#663399', '#581C87', '#4A044E'],
  },
  {
    id: 'marron',
    labelFr: 'marron / brun',
    labelEn: 'brown',
    labelEs: 'marrón',
    triggers: ['marron', 'brun', 'brune', 'bruns', 'brown', 'cafe', 'chocolat'],
    shades: ['#EDE0D4', '#DEB887', '#D2B48C', '#BC8F8F', '#C19A6B', '#CD853F', '#C68642', '#B5651D', '#D2691E', '#8B7D6B', '#A0522D', '#8B4513', '#6F4E37', '#5C4033', '#4E342E', '#3C280D'],
  },
  {
    id: 'gris',
    labelFr: 'gris',
    labelEn: 'gray',
    labelEs: 'gris',
    triggers: ['gris', 'grise', 'gray', 'grey'],
    shades: ['#F4F4F5', '#E4E4E7', '#DCDCDC', '#D3D3D3', '#CBD5E1', '#C0C0C0', '#A9A9A9', '#9CA3AF', '#808080', '#708090', '#696969', '#52525B', '#3F3F46', '#334155', '#2F4F4F', '#27272A'],
  },
  {
    id: 'noir',
    labelFr: 'noir',
    labelEn: 'black',
    labelEs: 'negro',
    triggers: ['noir', 'noire', 'noirs', 'black', 'negro', 'negra'],
    shades: ['#3F3F46', '#334155', '#2F4F4F', '#27272A', '#264653', '#1E1B4B', '#1B4332', '#191970', '#18181B', '#121212', '#0F172A', '#0B192C', '#0A1F18', '#09090B', '#050505', '#000000'],
  },
  {
    id: 'blanc',
    labelFr: 'blanc',
    labelEn: 'white',
    labelEs: 'blanco',
    triggers: ['blanc', 'blanche', 'blancs', 'white', 'blanco', 'blanca'],
    shades: ['#FFFFFF', '#FFFAFA', '#FAFAFA', '#F8F8FF', '#F5FFFA', '#F0FFFF', '#F5F5F5', '#F5F5F0', '#F4F4F5', '#FFFAF0', '#FFFFF0', '#FFF5EE', '#FDF5E6', '#FAF0E6', '#FAEBD7'],
  },
  {
    id: 'beige',
    labelFr: 'beige / crème',
    labelEn: 'beige / cream',
    labelEs: 'beige / crema',
    triggers: ['beige', 'creme', 'cream', 'crema', 'sable', 'sand', 'lin', 'linen', 'ecru', 'ivoire', 'ivory'],
    shades: ['#FFFFF0', '#FFF8DC', '#FFEFD5', '#FFEBCD', '#FAF0E6', '#F5F5DC', '#FAEBD7', '#FFE4C4', '#F7E7CE', '#F5DEB3', '#EDE0D4', '#E6D5B8', '#FFDEAD', '#D2B48C', '#DEB887', '#C19A6B'],
  },
  {
    id: 'turquoise',
    labelFr: 'turquoise / cyan',
    labelEn: 'turquoise / cyan',
    labelEs: 'turquesa / cian',
    triggers: ['turquoise', 'cyan', 'aqua', 'cian', 'turquesa', 'canard', 'teal', 'petrole'],
    shades: ['#E0FFFF', '#CCFBF1', '#AFEEEE', '#7FFFD4', '#5EEAD4', '#48D1CC', '#40E0D0', '#00FFFF', '#00CED1', '#20B2AA', '#14B8A6', '#0D9488', '#008B8B', '#008080', '#115E59', '#134E4A'],
  },
  {
    id: 'or',
    labelFr: 'or / doré',
    labelEn: 'gold',
    labelEs: 'dorado / oro',
    triggers: ['or', 'dore', 'gold', 'dorado', 'oro', 'bronze'],
    shades: ['#FAFAD2', '#F7E7CE', '#EEE8AA', '#F5DEB3', '#FDE047', '#F4C430', '#FFD700', '#FFBF00', '#DAA520', '#EAB308', '#CA8A04', '#CC9900', '#B8860B', '#854D0E'],
  },
  {
    id: 'argent',
    labelFr: 'argent / métallique',
    labelEn: 'silver',
    labelEs: 'plateado / plata',
    triggers: ['argent', 'argente', 'silver', 'plateado', 'plata', 'metal'],
    shades: ['#F4F4F5', '#E4E4E7', '#DCDCDC', '#D3D3D3', '#CBD5E1', '#C0C0C0', '#B0C4DE', '#A9A9A9', '#9CA3AF', '#778899', '#708090', '#52525B'],
  },
  {
    id: 'bordeaux',
    labelFr: 'bordeaux / vin',
    labelEn: 'burgundy / wine',
    labelEs: 'burdeos / vino',
    triggers: ['bordeaux', 'burgundy', 'burdeos', 'vin', 'wine', 'grenat', 'garnet', 'bordeau'],
    shades: ['#DB7093', '#B83B5E', '#9E4770', '#CD5C5C', '#DC143C', '#B22222', '#9B111E', '#960018', '#8B0000', '#800000', '#722F37', '#6D071A', '#58111A', '#4A0404'],
  },
  {
    id: 'corail',
    labelFr: 'corail / saumon',
    labelEn: 'coral / salmon',
    labelEs: 'coral / salmón',
    triggers: ['corail', 'coral', 'saumon', 'salmon', 'peche', 'peach', 'abricot', 'apricot'],
    shades: ['#FFF7ED', '#FFEDD5', '#FFDAB9', '#FED7AA', '#FFA07A', '#E9967A', '#F08080', '#FA8072', '#F87171', '#FB923C', '#FF7F50', '#E2725B', '#FF6347', '#CD5C5C'],
  },
  {
    id: 'saumon',
    labelFr: 'saumon',
    labelEn: 'salmon',
    labelEs: 'salmón',
    triggers: ['saumon', 'salmon'],
    shades: ['#FFE4E1', '#FFDAB9', '#FED7AA', '#FDBA74', '#FFA07A', '#F08080', '#E9967A', '#FA8072', '#FF7F50', '#F87171', '#E2725B', '#CD5C5C'],
  },
  {
    id: 'indigo',
    labelFr: 'indigo',
    labelEn: 'indigo',
    labelEs: 'índigo',
    triggers: ['indigo', 'anil'],
    shades: ['#E6E6FA', '#DDD6FE', '#B0C4DE', '#9370DB', '#7B68EE', '#6A5ACD', '#6495ED', '#4169E1', '#483D8B', '#663399', '#4B0082', '#1E3A8A', '#1E1B4B', '#191970'],
  },
  {
    id: 'olive',
    labelFr: 'olive / kaki',
    labelEn: 'olive / khaki',
    labelEs: 'oliva / caqui',
    triggers: ['olive', 'oliva', 'kaki', 'khaki', 'caqui'],
    shades: ['#EEE8AA', '#F0E68C', '#BDB76B', '#9ACD32', '#94B447', '#84A98C', '#8FBC8F', '#808000', '#6B8E23', '#5A5A40', '#556B2F', '#4D7C0F', '#52796F', '#2F4F4F'],
  },
  {
    id: 'magenta',
    labelFr: 'magenta / fuchsia',
    labelEn: 'magenta / fuchsia',
    labelEs: 'magenta / fucsia',
    triggers: ['magenta', 'fuchsia', 'fucsia', 'framboise'],
    shades: ['#FBCFE8', '#F472B6', '#EE82EE', '#EC4899', '#DA70D6', '#FF69B4', '#FF00FF', '#FF1493', '#DE3163', '#C71585', '#B83B5E', '#8B008B', '#831843', '#4A044E'],
  },
  {
    id: 'menthe',
    labelFr: 'menthe',
    labelEn: 'mint',
    labelEs: 'menta',
    triggers: ['menthe', 'mint', 'menta'],
    shades: ['#F5FFFA', '#ECFDF5', '#CCFBF1', '#D1FAE5', '#A7F3D0', '#98FB98', '#7FFFD4', '#5EEAD4', '#66CDAA', '#00FA9A', '#00FF7F', '#20B2AA', '#10B981', '#0D9488'],
  },
  {
    id: 'lavande',
    labelFr: 'lavande / lilas',
    labelEn: 'lavender / lilac',
    labelEs: 'lavanda / lila',
    triggers: ['lavande', 'lavender', 'lavanda', 'lilas', 'lilac', 'lila', 'parme'],
    shades: ['#F8F8FF', '#FFF0F5', '#F3E8FF', '#E6E6FA', '#DDD6FE', '#D8BFD8', '#C8A2C8', '#DDA0DD', '#C084FC', '#9370DB', '#BA55D3', '#7B68EE', '#6A5ACD', '#663399'],
  },
  {
    id: 'terracotta',
    labelFr: 'terracotta / cuivre',
    labelEn: 'terracotta / copper',
    labelEs: 'terracota / cobre',
    triggers: ['terracotta', 'terracota', 'rouille', 'rust', 'cuivre', 'copper', 'cobre', 'brique'],
    shades: ['#FED7AA', '#F4A460', '#E9967A', '#E2725B', '#CD853F', '#B87333', '#D2691E', '#B7410E', '#CC5500', '#A0522D', '#B22222', '#8B4513', '#7C2D12'],
  },
];

// Imprecise style/mood words also ask user to pick among 12–16 shades
export const MOOD_FILTERS: MoodFilterDefinition[] = [
  {
    id: 'pastel',
    labelFr: 'pastel',
    triggers: ['pastel', 'doux', 'douce', 'soft', 'suave', 'tendre'],
    shades: ['#FFF0F5', '#FCE7F3', '#F3E8FF', '#E6E6FA', '#DBEAFE', '#E0F2FE', '#CCFBF1', '#D1FAE5', '#ECFDF5', '#FEF9C3', '#FEF08A', '#FFEDD5', '#FED7AA', '#FFE4E1', '#F5F5DC', '#EDE0D4'],
  },
  {
    id: 'clair',
    labelFr: 'claire',
    triggers: ['clair', 'claire', 'light', 'claro', 'pale'],
    shades: ['#FFFFFF', '#F5F5F0', '#F4F4F5', '#E0F2FE', '#DBEAFE', '#D1FAE5', '#ECFDF5', '#FCE7F3', '#F3E8FF', '#FEF9C3', '#FEF08A', '#FFEDD5', '#F7E7CE', '#E6D5B8'],
  },
  {
    id: 'fonce',
    labelFr: 'foncée',
    triggers: ['fonce', 'foncee', 'sombre', 'dark', 'oscuro', 'deep', 'profond', 'nuit'],
    shades: ['#334155', '#27272A', '#2F4F4F', '#264653', '#1E3A8A', '#000080', '#191970', '#1E1B4B', '#4A044E', '#58111A', '#6D071A', '#094235', '#1B4332', '#3C280D', '#18181B', '#09090B'],
  },
  {
    id: 'vif',
    labelFr: 'vive',
    triggers: ['vif', 'vive', 'bright', 'vibrant', 'fluo', 'neon', 'electrique', 'intense'],
    shades: ['#00FFFF', '#38BDF8', '#3B82F6', '#2563EB', '#10B981', '#00FF7F', '#32CD32', '#FACC15', '#FFBF00', '#F97316', '#EF4444', '#DE3163', '#FF1493', '#FF00FF', '#9333EA'],
  },
  {
    id: 'chaud',
    labelFr: 'chaude',
    triggers: ['chaud', 'chaude', 'warm', 'calido'],
    shades: ['#FFF7ED', '#FED7AA', '#FDE047', '#F4C430', '#FFBF00', '#FB923C', '#F97316', '#E2725B', '#FF6347', '#EF4444', '#CC5500', '#B7410E', '#9B111E', '#6D071A', '#6F4E37'],
  },
  {
    id: 'froid',
    labelFr: 'froide',
    triggers: ['froid', 'froide', 'cool', 'frio'],
    shades: ['#F0F8FF', '#E0F2FE', '#ADD8E6', '#87CEEB', '#5EEAD4', '#40E0D0', '#38BDF8', '#4A70B5', '#2563EB', '#0284C7', '#0D9488', '#10B981', '#2E8B57', '#1E3A8A', '#1B4332', '#4B0082'],
  },
  {
    id: 'neutre',
    labelFr: 'neutre',
    triggers: ['neutre', 'neutral', 'neutro', 'sobre', 'discret', 'lecture'],
    shades: ['#FFFFFF', '#F5F5F0', '#F4F4F5', '#EDE0D4', '#E6D5B8', '#E4E4E7', '#CBD5E1', '#D2B48C', '#9CA3AF', '#8B7D6B', '#84A98C', '#6B7280', '#5A5A40', '#52525B', '#334155', '#18181B'],
  },
];
