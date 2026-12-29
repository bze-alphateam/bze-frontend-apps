'use client';

import {useState} from 'react';
import {preinit} from 'react-dom';
import {Button, chakra, Field, Flex, Input, NativeSelect} from '@chakra-ui/react';
import {LuChevronDown} from 'react-icons/lu';
import {
    BRANDING_COLOR_KEYS, BRANDING_COLOR_LABELS, BRANDING_FONTS, BRANDING_PALETTE_LABELS, BRANDING_PALETTES, BRANDING_TEMPLATES, brandingColorName, brandingFont,
    brandingFontsStylesheetUrl, brandingFromTemplate, brandKitFromFields, brandKitMode, brandKitToFields, colorPickerValue, contrastText, isValidBrandingColor,
    removeBrandKitText, templateOfKit, tokenOfFields, type BrandingColors, type BrandingPalette, type BrandingTemplate, type DenomBranding,
} from '@bze/bze-ui-kit';
import {inputProps, monoProps, type ActionFormProps} from './forms';
import type {TokenFormProps} from './token-forms';

const label = {fontSize: '14px', fontWeight: '600'} as const;

/** The templates offered before "All 20 templates". */
const FIRST_TEMPLATES = ['honey', 'ocean', 'mint', 'royal'];

const Swatch = ({color}: {color: string}) => <chakra.span w="14px" h="14px" borderRadius="6px" borderWidth="1px" borderColor="hg.lineStrong" flex="none" style={{background: color}} aria-hidden />;

const Templates = ({applied, onApply}: {applied: BrandingTemplate | undefined; onApply: (template: BrandingTemplate) => void}) => {
    const [all, setAll] = useState(false);
    return (
        <Flex direction="column" gap="10px">
            <chakra.strong {...label}>Start from a template</chakra.strong>
            <Flex wrap="wrap" gap="8px" align="center">
                {BRANDING_TEMPLATES.filter((t) => all || FIRST_TEMPLATES.includes(t.id)).map((t) => (
                    <chakra.button
                        key={t.id} type="button" aria-pressed={applied?.id === t.id} onClick={() => onApply(t)} data-testid={`brand-template-${t.id}`}
                        display="flex" alignItems="center" gap="8px" minH="44px" px="14px" borderRadius="12px" borderWidth="1px" bg="transparent" cursor="pointer"
                        borderColor={applied?.id === t.id ? 'app.focusRing' : 'hg.lineStrong'} color="fg" fontSize="14px" fontWeight="600"
                    >
                        <Swatch color={t.branding.dark.background} />
                        <Swatch color={t.branding.dark.primary} />
                        {t.name}
                    </chakra.button>
                ))}
                {!all && (
                    <Button type="button" variant="plain" size="sm" color="hg.link" onClick={() => setAll(true)} data-testid="brand-templates-all">
                        {`All ${BRANDING_TEMPLATES.length} templates`} <LuChevronDown />
                    </Button>
                )}
            </Flex>
        </Flex>
    );
};

const ColorField = ({palette, name, value, onChange}: {palette: BrandingPalette; name: keyof BrandingColors; value: string; onChange: (value: string) => void}) => {
    const full = brandingColorName(palette, name);
    return (
        <Field.Root invalid={!isValidBrandingColor(value)}>
            <Field.Label fontSize="13px" fontWeight="600">{BRANDING_COLOR_LABELS[name]}</Field.Label>
            <Flex gap="8px" align="center" w="100%">
                <chakra.input
                    type="color" aria-label={`${full} picker`} value={colorPickerValue(value)} onChange={(e) => onChange(e.target.value)}
                    w="44px" h="44px" p="0" border="0" bg="transparent" cursor="pointer" flex="none"
                />
                <Input
                    {...inputProps} {...monoProps} aria-label={full} maxLength={7} placeholder="#000000" value={value} minW="0"
                    onChange={(e) => onChange(e.target.value.trim())} data-testid={`brand-${palette}-${name}`}
                />
            </Flex>
        </Field.Root>
    );
};

/** A sample card in one palette of the kit; a colour still being typed is left out. */
const PalettePreview = ({kit, palette, name, ticker}: {kit: DenomBranding; palette: BrandingPalette; name: string; ticker: string}) => {
    const color = (key: keyof BrandingColors) => (isValidBrandingColor(kit[palette][key]) ? kit[palette][key] : undefined);
    const primary = color('primary');
    return (
        <Flex
            direction="column" gap="10px" p="18px" borderRadius="14px" borderWidth="1px" borderColor="hg.lineStrong" minW="0" data-testid={`brand-preview-${palette}`}
            style={{background: color('background'), color: color('text'), fontFamily: brandingFont(kit.font)?.family}}
        >
            <chakra.span fontSize="12px" fontWeight="600" style={{color: color('secondary')}}>{BRANDING_PALETTE_LABELS[palette]}</chakra.span>
            <chakra.strong fontSize="22px" lineHeight="1.2" overflowWrap="anywhere">{name}</chakra.strong>
            <chakra.span fontSize="14px" style={{color: color('secondary')}}>{`Stake your ${ticker}`}</chakra.span>
            <chakra.span alignSelf="flex-start" borderRadius="12px" px="16px" py="10px" fontSize="14px" fontWeight="700" style={primary ? {background: primary, color: contrastText(primary)} : undefined}>
                {`Get ${ticker}`}
            </chakra.span>
        </Flex>
    );
};

/** The switch between editing and removing, in the form card's header; only for a token that has a kit. */
export const BrandKitModeButton = ({fields, ctx, onChange}: Pick<ActionFormProps, 'fields' | 'ctx' | 'onChange'>) => {
    if (!tokenOfFields(fields, ctx)?.brandKit?.kit) return null;
    const removing = brandKitMode(fields) === 'remove';
    return (
        <Button
            type="button" variant="plain" size="sm" ms="auto" px="0" color={removing ? 'hg.link' : 'hg.danger.text'} data-testid="brand-kit-mode"
            onClick={() => onChange({...fields, mode: removing ? 'edit' : 'remove'})}
        >
            {removing ? 'Edit brand kit' : 'Remove brand kit'}
        </Button>
    );
};

const twoColumns = {display: 'grid', gridTemplateColumns: {base: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))'}} as const;

const BrandKitEditor = ({fields, onChange, token, ticker}: TokenFormProps) => {
    // the previews draw the kit's real font; preinit never suspends the page while it loads
    preinit(brandingFontsStylesheetUrl(), {as: 'style', precedence: 'default'});
    const kit = brandKitFromFields(fields);
    return (
        <>
            <Templates applied={templateOfKit(kit)} onApply={(t) => onChange({...fields, ...brandKitToFields(brandingFromTemplate(t)), whole: 'yes'})} />
            <Field.Root>
                <Field.Label {...label}>Font</Field.Label>
                <NativeSelect.Root>
                    <NativeSelect.Field {...inputProps} aria-label="Font" value={kit.font} onChange={(e) => onChange({...fields, font: e.target.value})} data-testid="brand-font">
                        {!brandingFont(kit.font) && <option value={kit.font}>{kit.font || 'Pick a font'}</option>}
                        {BRANDING_FONTS.map((f) => <option key={f.slug} value={f.slug}>{f.label}</option>)}
                    </NativeSelect.Field>
                    <NativeSelect.Indicator />
                </NativeSelect.Root>
            </Field.Root>
            <chakra.div {...twoColumns} gap="24px">
                {BRANDING_PALETTES.map((palette) => (
                    <Flex key={palette} direction="column" gap="14px" minW="0">
                        <strong>{`${BRANDING_PALETTE_LABELS[palette]} palette`}</strong>
                        {BRANDING_COLOR_KEYS.map((key) => (
                            <ColorField key={key} palette={palette} name={key} value={kit[palette][key]} onChange={(value) => onChange({...fields, [`${palette}.${key}`]: value})} />
                        ))}
                    </Flex>
                ))}
            </chakra.div>
            <Flex direction="column" gap="12px">
                <strong>Preview</strong>
                <chakra.div {...twoColumns} gap="12px">
                    {BRANDING_PALETTES.map((palette) => <PalettePreview key={palette} kit={kit} palette={palette} name={token.metadata.name || ticker} ticker={ticker} />)}
                </chakra.div>
            </Flex>
        </>
    );
};

/** The brand kit form: a template or the font and the eight colours with a preview, or removing the kit. */
export const BrandKitBody = (props: TokenFormProps) => {
    const {fields, onChange, ctx, token, ticker, staged} = props;
    if (!token.brandKit) {
        return <chakra.p m="0" fontSize="13px" color="hg.text.secondary" data-testid="brand-kit-unread">{`The brand kit of ${ticker} could not be read. Try again in a moment.`}</chakra.p>;
    }
    return (
        <>
            {/* the composer's form card has the switch in its header */}
            {!staged && <BrandKitModeButton fields={fields} ctx={ctx} onChange={onChange} />}
            {brandKitMode(fields) === 'remove'
                ? <chakra.p m="0" fontSize="14px" color="hg.text.secondary" data-testid="brand-kit-remove">{removeBrandKitText(ticker)}</chakra.p>
                : <BrandKitEditor {...props} />}
        </>
    );
};
