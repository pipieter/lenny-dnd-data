import { Fluff } from '../../5etools-collector/types/fluff';
import { ReprintTag } from '../../5etools-collector/types/internal/base';
import { EntryImage, HRef } from '../../5etools-collector/types/internal/entry';

export const FiveEToolsPages = {
    actions: 'actions',
    backgrounds: 'backgrounds',
    bestiary: 'bestiary',
    charCreationOptions: 'charcreationoptions',
    classes: 'classes',
    conditionsDiseases: 'conditionsdiseases',
    cultsBoons: 'cultsboons',
    deities: 'deities',
    feats: 'feats',
    items: 'items',
    languages: 'languages',
    objects: 'objects',
    optionalFeatures: 'optionalfeatures',
    races: 'races',
    spells: 'spells',
    tables: 'tables',
    trapshazards: 'trapshazards',
    variantRules: 'variantrules',
    vehicles: 'vehicles',
} as const;

export type FiveEToolsPage = (typeof FiveEToolsPages)[keyof typeof FiveEToolsPages];

function removeAccents(str: string): string {
    str = str.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    str = str.replaceAll('"', '');
    const replacements: Record<string, string> = {
        æ: 'ae',
        Æ: 'Ae',
        œ: 'oe',
        Œ: 'Oe',
        ß: 'ss',
        ø: 'o',
        Ø: 'O',
        ñ: 'n',
        Ñ: 'N',
    };

    return str.replace(/[^A-Za-z0-9._-]/g, (c) => replacements[c] || c);
}

/*
 * ##### BASIC URLS #####
 */

export function get5eToolsUrl(page: string): string {
    page = page.toLowerCase();
    return encodeURI(`https://5e.tools/${page}`);
}

export function getImageUrl(path: string): string {
    return encodeURI(`https://5e.tools/img/${path}`);
}

export function getAudioUrl(path: string): string {
    return encodeURI(`https://5e.tools/audio/${path}`);
}

export function getCreatureTokenUrl(name: string, source: string) {
    name = removeAccents(name);
    const url = `https://5e.tools/img/${FiveEToolsPages.bestiary}/tokens/${source}/${name}.webp`;
    return encodeURI(url);
}

export function getObjectTokenUrl(name: string, source: string) {
    const url = `https://5e.tools/img/${FiveEToolsPages.objects}/tokens/${source}/${name}.webp`;
    return encodeURI(url);
}

export function getVehicleTokenUrl(name: string, source: string) {
    const url = `https://5e.tools/img/${FiveEToolsPages.vehicles}/tokens/${source}/${name}.webp`;
    return encodeURI(url);
}

/*
 * ##### URLS WITH NAME-SOURCE QUERIES #####
 */

function cleanNameSourceUrlComponent(comp: string): string {
    comp = comp.toLowerCase();
    comp = encodeURIComponent(comp);
    comp = comp.replaceAll(',', '%2c');
    return comp;
}

function buildNameSourceUrl(page: FiveEToolsPage, name: string, source: string): string {
    // Clean special symbols from the name and source
    name = cleanNameSourceUrlComponent(name);
    source = cleanNameSourceUrlComponent(source);

    const query = name && source ? `#${name}_${source}` : '';
    return `https://5e.tools/${page}.html${query}`;
}

export function getActionsUrl(name: string, source: string) {
    return buildNameSourceUrl(FiveEToolsPages.actions, name, source);
}

export function getBackgroundsUrl(name: string, source: string = 'PHB') {
    return buildNameSourceUrl(FiveEToolsPages.backgrounds, name, source);
}

export function getBestiaryUrl(name: string, source: string) {
    return buildNameSourceUrl(FiveEToolsPages.bestiary, name, source);
}

export function getCharCreationOptionUrl(name: string, source: string) {
    return buildNameSourceUrl(FiveEToolsPages.charCreationOptions, name, source);
}

export function getClassesUrl(name: string, source: string) {
    return buildNameSourceUrl(FiveEToolsPages.classes, name, source);
}

export function getConditionsDiseasesUrl(name: string, source: string) {
    return buildNameSourceUrl(FiveEToolsPages.conditionsDiseases, name, source);
}

export function getDeitiesUrl(name: string, source: string, pantheon: string) {
    return buildNameSourceUrl(FiveEToolsPages.deities, `${name}_${pantheon}`, source);
}

export function getFeatsUrl(name: string, source: string) {
    return buildNameSourceUrl(FiveEToolsPages.feats, name, source);
}

export function getItemsUrl(name: string, source: string) {
    return buildNameSourceUrl(FiveEToolsPages.items, name, source);
}

export function getLanguagesUrl(name: string, source: string) {
    return buildNameSourceUrl(FiveEToolsPages.languages, name, source);
}

export function getObjectsUrl(name: string, source: string) {
    return buildNameSourceUrl(FiveEToolsPages.objects, name, source);
}

export function getOptionalFeaturesUrl(name: string, source: string) {
    return buildNameSourceUrl(FiveEToolsPages.optionalFeatures, name, source);
}

export function getRulesUrl(name: string, source: string) {
    return buildNameSourceUrl(FiveEToolsPages.variantRules, name, source);
}

export function getSpellsUrl(name: string, source: string) {
    return buildNameSourceUrl(FiveEToolsPages.spells, name, source);
}

export function getSpeciesUrl(name: string, source: string) {
    return buildNameSourceUrl(FiveEToolsPages.races, name, source);
}

export function getSubclassUrl(
    className: string,
    classSource: string,
    subclassName: string,
    subclassSource: string,
    level: number | null = null
) {
    const classUrl = getClassesUrl(className, classSource);
    subclassName = cleanNameSourceUrlComponent(subclassName);
    subclassSource = cleanNameSourceUrlComponent(subclassSource);
    const subclassQuery = `sub_${subclassName.toLowerCase()}_${subclassSource.toLowerCase()}=b1`;

    if (!level) return `${classUrl},state:${subclassQuery}`;

    const levelInfoQuery = `feature=s${level - 1}-0`; // Level 1 = 0
    return `${classUrl},state:${levelInfoQuery}~${subclassQuery}`;
}

export function getTablesUrl(name: string, source: string | null = null) {
    if (!source) source = 'dmg'; // defaults to dmg
    return buildNameSourceUrl(FiveEToolsPages.tables, name, source);
}

export function getTrapsUrl(name: string, source: string) {
    return buildNameSourceUrl(FiveEToolsPages.trapshazards, name, source);
}

export function getVehiclesUrl(name: string, source: string) {
    return buildNameSourceUrl(FiveEToolsPages.vehicles, name, source);
}

export function getCultsBoonsUrl(name: string, source: string) {
    return buildNameSourceUrl(FiveEToolsPages.cultsBoons, name, source);
}

/*
 * ##### UTILITY URLS #####
 */

export function getHrefUrl(href: HRef) {
    if (href.type === 'external') return encodeURI(href.url);
    if (href.type === 'internal') return getImageUrl(href.path);
    throw `Unknown HREF type in ${href}`;
}

export function getEntryImageUrl(image: EntryImage | null | undefined): string | null {
    if (!image) return null;
    return getHrefUrl(image.href);
}

export function getFluffImageUrl(fluff: Fluff | undefined | null): string | null {
    const image = fluff?.images?.[0];
    if (!image) return null;
    return getEntryImageUrl(image);
}

function getReprintTagEndpoint(tag: ReprintTag | null): FiveEToolsPage | null {
    if (!tag) return null;
    const endpoints: Record<ReprintTag, FiveEToolsPage> = {
        boon: FiveEToolsPages.cultsBoons,
        feat: FiveEToolsPages.feats,
        hazard: FiveEToolsPages.trapshazards,
        item: FiveEToolsPages.items,
        variantrule: FiveEToolsPages.variantRules,
    };
    const endpoint = endpoints[tag];
    if (endpoint) return endpoint;
    throw `Unsupported ReprintTag: ${tag} - no known URL endpoint`;
}

export function getReprintUrl(name: string, source: string, tag: ReprintTag | null, type: FiveEToolsPage) {
    const page = getReprintTagEndpoint(tag) ?? type;
    return buildNameSourceUrl(page, name, source);
}
