'use client';

import React, {useState} from "react";
import {preinit} from "react-dom";
import {Box, chakra, Flex} from "@chakra-ui/react";
import {LuArrowRight} from "react-icons/lu";
import {
    type ActionContext, type ActionFields, adminTokenTicker, BRANDING_COLOR_KEYS, BRANDING_COLOR_LABELS, BRANDING_FONTS, BRANDING_PALETTE_LABELS, BRANDING_PALETTES, BRANDING_TEMPLATES,
    brandingColorName, type BrandingColors, brandingFont, brandingFontsStylesheetUrl, brandingFromTemplate, type BrandingPalette, brandKitFromFields, brandKitMode,
    brandKitToFields, colorPickerValue, contrastText, formFields, isValidBrandingColor, removeBrandKitText, templateOfKit, TOKEN_BRAND_KIT_ID, tokenOfFields,
} from "@bze/bze-ui-kit";

import {ts} from "../../kit";
import {Muted, TextButton} from "../bits";
import {monoText, SelectField, TextField} from "./fields";
import type {TokenBodyProps} from "./token-forms";

/** The templates shown before "All templates", in this order; they keep their place when the others join them. */
const FIRST_TEMPLATES = ["honey", "ocean", "mint", "royal"];
const isFirst = ({id}: { id: string }) => FIRST_TEMPLATES.includes(id);
const SHORT_LIST = BRANDING_TEMPLATES.filter(isFirst).sort((a, b) => FIRST_TEMPLATES.indexOf(a.id) - FIRST_TEMPLATES.indexOf(b.id));
const FULL_LIST = [...SHORT_LIST, ...BRANDING_TEMPLATES.filter((template) => !isFirst(template))];

const Swatch = ({color}: { color: string }) => (
    <Box as="span" aria-hidden="true" w="14px" h="14px" flex="none" borderRadius="4px" borderWidth="1px" borderStyle="solid" borderColor={ts.borderStrong} style={{backgroundColor: color}}/>
);

function Templates({fields, onChange}: Pick<TokenBodyProps, "fields" | "onChange">) {
    const [all, setAll] = useState(false);
    const applied = templateOfKit(brandKitFromFields(fields))?.id;
    return (
        <Flex direction="column" gap="10px" role="group" aria-label="Start from a template">
            <chakra.span fontSize="14px" fontWeight={600}>Start from a template</chakra.span>
            <Flex wrap="wrap" align="center" gap="8px">
                {(all ? FULL_LIST : SHORT_LIST).map((template) => (
                    <chakra.button
                        key={template.id}
                        type="button"
                        aria-pressed={applied === template.id}
                        onClick={() => onChange(brandKitToFields(brandingFromTemplate(template)))}
                        display="inline-flex"
                        alignItems="center"
                        gap="6px"
                        minH="44px"
                        px="14px"
                        font="inherit"
                        fontSize="14px"
                        fontWeight={600}
                        color={ts.fg}
                        bg="transparent"
                        borderWidth="1px"
                        borderStyle="solid"
                        borderColor={applied === template.id ? ts.pri : ts.borderStrong}
                        borderRadius="12px"
                        cursor="pointer"
                    >
                        <Swatch color={template.branding.dark.background}/>
                        <Swatch color={template.branding.dark.primary}/>
                        {template.name}
                    </chakra.button>
                ))}
                {!all && (
                    <TextButton onClick={() => setAll(true)}>
                        {`All ${BRANDING_TEMPLATES.length} templates`}
                        <LuArrowRight size={14} aria-hidden="true"/>
                    </TextButton>
                )}
            </Flex>
        </Flex>
    );
}

function ColorField({palette, name, value, onChange}: { palette: BrandingPalette; name: keyof BrandingColors; value: string; onChange: (value: string) => void }) {
    const full = brandingColorName(palette, name);
    return (
        <Flex gap="8px" align="flex-end">
            <chakra.input
                type="color"
                aria-label={`${full} picker`}
                value={colorPickerValue(value)}
                onChange={(event) => onChange(event.target.value)}
                w="44px"
                h="48px"
                p="0"
                flex="none"
                border="0"
                bg="transparent"
                cursor="pointer"
            />
            <TextField
                label={BRANDING_COLOR_LABELS[name]}
                aria-label={full}
                maxLength={7}
                placeholder="#000000"
                spellCheck={false}
                {...monoText}
                value={value}
                aria-invalid={isValidBrandingColor(value) ? undefined : true}
                onChange={(event) => onChange(event.target.value.trim())}
            />
        </Flex>
    );
}

/** The brand kit's fields: a template to start from, the font and the eight colours; or that the kit goes. */
export function BrandKitBody({fields, onChange, token, ticker}: TokenBodyProps) {
    if (!token.brandKit) return <Muted>{`The brand kit of ${ticker} could not be read. Try again in a moment.`}</Muted>;
    if (brandKitMode(fields) === "remove") return <chakra.p m="0" color={ts.muted}>{removeBrandKitText(ticker)}</chakra.p>;

    const kit = brandKitFromFields(fields);
    return (
        <>
            <Templates fields={fields} onChange={onChange}/>
            <SelectField
                label="Font"
                value={kit.font}
                options={[...(brandingFont(kit.font) ? [] : [{value: kit.font, label: kit.font || "Pick a font"}]), ...BRANDING_FONTS.map(({slug, label}) => ({value: slug, label}))]}
                onChange={(font) => onChange({font})}
            />
            <Box display="grid" gridTemplateColumns={{base: "minmax(0, 1fr)", md: "repeat(2, minmax(0, 1fr))"}} gap="24px">
                {BRANDING_PALETTES.map((palette) => (
                    <Flex key={palette} direction="column" gap="14px" minW="0" role="group" aria-label={`${BRANDING_PALETTE_LABELS[palette]} palette`}>
                        <chakra.strong>{`${BRANDING_PALETTE_LABELS[palette]} palette`}</chakra.strong>
                        {BRANDING_COLOR_KEYS.map((key) => (
                            <ColorField key={key} palette={palette} name={key} value={kit[palette][key]} onChange={(value) => onChange({[`${palette}.${key}`]: value})}/>
                        ))}
                    </Flex>
                ))}
            </Box>
        </>
    );
}

interface BrandKitProps {
    fields: ActionFields;
    ctx: ActionContext;
}

/** Between editing the kit and removing it; only for a token that has one. */
export function BrandKitModeButton({fields, ctx, onChange}: BrandKitProps & { onChange: (fields: ActionFields) => void }) {
    if (!tokenOfFields(fields, ctx)?.brandKit?.kit) return null;
    const removing = brandKitMode(fields) === "remove";
    return (
        <TextButton color={removing ? ts.pri : ts.danger} onClick={() => onChange({...fields, mode: removing ? "edit" : "remove"})}>
            {removing ? "Edit brand kit" : "Remove brand kit"}
        </TextButton>
    );
}

/** The token's name in each palette of the kit being edited; nothing while there is none to show. */
export function BrandKitPreview({fields, ctx}: BrandKitProps) {
    const token = tokenOfFields(fields, ctx);
    const shown = token?.brandKit ? formFields(TOKEN_BRAND_KIT_ID, fields, ctx) : null;
    if (!token || !shown || brandKitMode(shown) === "remove") return null;
    // The previews draw the kit's real font; preinit never suspends the page while it loads.
    preinit(brandingFontsStylesheetUrl(), {as: "style", precedence: "default"});

    const kit = brandKitFromFields(shown);
    const ticker = adminTokenTicker(token, ctx);
    return (
        <>
            {BRANDING_PALETTES.map((palette) => {
                // A colour still being typed is left out.
                const color = (key: keyof BrandingColors) => (isValidBrandingColor(kit[palette][key]) ? kit[palette][key] : undefined);
                const primary = color("primary");
                return (
                    <Flex
                        key={palette}
                        data-testid={`brand-preview-${palette}`}
                        direction="column"
                        gap="10px"
                        p="18px"
                        borderRadius="14px"
                        borderWidth="1px"
                        borderStyle="solid"
                        borderColor={ts.borderStrong}
                        minW="0"
                        style={{backgroundColor: color("background"), color: color("text"), fontFamily: brandingFont(kit.font)?.family}}
                    >
                        <chakra.span fontSize="12px" fontWeight={600} style={{color: color("secondary")}}>{BRANDING_PALETTE_LABELS[palette]}</chakra.span>
                        <chakra.strong fontSize="22px" lineHeight="1.2" overflowWrap="anywhere">{token.metadata.name || ticker}</chakra.strong>
                        <chakra.span fontSize="14px" style={{color: color("secondary")}}>{`Stake your ${ticker}`}</chakra.span>
                        <chakra.span alignSelf="flex-start" px="16px" py="10px" borderRadius="12px" fontSize="14px" fontWeight={700} style={primary ? {backgroundColor: primary, color: contrastText(primary)} : undefined}>
                            {`Get ${ticker}`}
                        </chakra.span>
                    </Flex>
                );
            })}
        </>
    );
}
