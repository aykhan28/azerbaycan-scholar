import { describe, expect, it } from 'vitest';
import { splitAbstract, splitSentences } from './split-abstract.ts';

describe('splitSentences', () => {
  it('does not split on abbreviations, initials or decimal numbers', () => {
    const text =
      'Tədqiqatda KBH, DP və B. qrupları üzrə p<0.05 (0,98±0,07 bal) nəticələri M.A. Topçubaşov adına mərkəzdə prof. Həsənov və b. tərəfindən 1990-cı ildə öyrənilmişdir. İkinci cümlə burada başlayır.';
    expect(splitSentences(text)).toHaveLength(2);
  });

  it('splits glued sentences after a period when followed by an uppercase letter', () => {
    const text =
      'В статье отмечается развитие науки и культуры.С одной стороны, это важно для региона.';
    expect(splitSentences(text)).toEqual([
      'В статье отмечается развитие науки и культуры.',
      'С одной стороны, это важно для региона.',
    ]);
  });
});

describe('splitAbstract', () => {
  it('splits a single-paragraph Russian + Azerbaijani + English abstract', () => {
    const mixed =
      'В статье представлены результаты исследования фона преморбидных заболеваний у больных острым гепатитом В. ' +
      'Таким образом, выявлено, что хронические соматические заболевания являются факторами риска развития узелкового полиартериита у больных острым гепатитом В. ' +
      'Məqalədə kəskin B virus hepatitli (KBH) xəstələrdə düyünlü poliarteriitin (DP) inkişafında premorbid fon xəstəliklərin rolu öyrənilmişdir. ' +
      'Buna görə də hepatitli xəstələrdə DP ilə ağırlaşmanı vaxtında aşkar etmək üçün yanaşı gedən xəstəliklərə xüsusi diqqət yetirmək lazımdır. ' +
      'The article presents the results of a study investigating the role of premorbid diseases in the development of polyarteritis nodosa in patients with acute hepatitis B. ' +
      'Therefore, it is necessary to discover polyarteritis nodosa in time and pay special attention to autoimmune and allergic diseases.';

    const result = splitAbstract(mixed);
    expect(result.status).toBe('split');
    expect(result.blocks.map((block) => block.lang)).toEqual(['ru', 'az', 'en']);
    expect(result.blocks[0]!.text).toContain('острым гепатитом В.');
    expect(result.blocks[1]!.text).toContain('Məqalədə kəskin B virus hepatitli');
    expect(result.blocks[1]!.text).toContain('diqqət yetirmək lazımdır.');
    expect(result.blocks[2]!.text).toContain('The article presents');
  });

  it('uses heading words such as Abstract and Резюме as block boundaries even when glued', () => {
    const mixed =
      'Annotasiya. Borçalı mahalının tarixi Azərbaycan tarixşünaslığında mühüm yer tutur. ' +
      'Tədqiqatın məqsədi bölgənin etnik tərkibini və tarixi mərhələlərini aydınlaşdırmaqdır. ' +
      'BorchalyAbstract. Today, the history of Borchali province holds significant contemporary relevance in regional historiography. ' +
      'The aim of the article is to clarify the origin of the toponym and the ethnic composition of the population.';

    const result = splitAbstract(mixed);
    expect(result.status).toBe('split');
    expect(result.blocks.map((block) => block.lang)).toEqual(['az', 'en']);
    expect(result.blocks[1]!.text).toMatch(/^Abstract\./);
  });

  it('absorbs a single foreign-looking sentence inside a single-language block', () => {
    const text =
      'Məqalədə metastatik kolorektal xərçəngli xəstələrdə molekulyar göstəricilər öyrənilmişdir. ' +
      'The analysis used MSI, RRM1 and MGMT biomarkers with standard clinical criteria. ' +
      'Tədqiqat nəticələri göstərmişdir ki, bu göstəricilər müalicənin seçilməsində mühüm əhəmiyyət daşıyır. ' +
      'Beləliklə, fərdiləşdirilmiş yanaşma xəstələrin proqnozunu yaxşılaşdırır.';

    const result = splitAbstract(text);
    expect(result.status).toBe('unchanged');
    expect(result.blocks).toEqual([]);
  });

  it('keeps an uncertain 1-sentence English tail in one field with a line break instead of splitting', () => {
    const text =
      'Annotasiya. Mədəni irsimizin öyrənilməsi və təbliği milli mədəniyyətlərin qarşısında duran aktual məsələdir. ' +
      'Bu baxımdan məqalə Şəkinin ipəkçilik ənənələrinin inkişafı tarixinin tədqiqinə həsr olunub. ' +
      'Development of ancient silk weaving traditions in Sheki and their historical importance in the region.';

    const result = splitAbstract(text);
    expect(result.status).toBe('line-broken');
    expect(result.blocks).toEqual([]);
    expect(result.text).toContain('\nDevelopment of ancient silk weaving');
  });

  it('leaves a clean single-language Azerbaijani abstract untouched', () => {
    const az =
      'Məqalədə Azərbaycan iqtisadiyyatının qeyri-neft sektorunun inkişaf perspektivləri təhlil olunur. ' +
      'Tədqiqatda statistik məlumatlar əsasında regional artım göstəriciləri müqayisə edilmişdir.';

    const result = splitAbstract(az);
    expect(result.status).toBe('unchanged');
    expect(result.text).toBe(az);
  });
});
