import {
  CabangItem,
  groupCabangByWilayah,
} from './cabang-wilayah.types';

describe('groupCabangByWilayah', () => {
  it('mengekstrak wilayah unik terurut dan memisahkan cabang tanpa wilayah', () => {
    const sample: CabangItem[] = [
      {
        id: 'cab-1',
        name: 'CABANG BOGOR',
        nameResmi: 'Ponpes Bogor',
        nameGlodemy: null,
        alamatProvName: 'Jawa Barat',
        alamatKabName: 'Kota Bogor',
        alamatKecName: 'Bogor Timur',
        wilayahId: 'wil-jb',
        wilayah: { id: 'wil-jb', name: 'WILAYAH JAWA BARAT' },
      },
      {
        id: 'cab-2',
        name: 'CABANG BANDUNG',
        nameResmi: null,
        nameGlodemy: null,
        alamatProvName: 'Jawa Barat',
        alamatKabName: 'Kota Bandung',
        alamatKecName: null,
        wilayahId: 'wil-jb',
        wilayah: { id: 'wil-jb', name: 'WILAYAH JAWA BARAT' },
      },
      {
        id: 'cab-3',
        name: 'CABANG ACEH',
        nameResmi: null,
        nameGlodemy: null,
        alamatProvName: 'Aceh',
        alamatKabName: null,
        alamatKecName: null,
        wilayahId: 'wil-ac',
        wilayah: { id: 'wil-ac', name: 'WILAYAH ACEH' },
      },
      {
        id: 'cab-4',
        name: 'CABANG BELUM TERPETAKAN',
        nameResmi: null,
        nameGlodemy: null,
        alamatProvName: null,
        alamatKabName: null,
        alamatKecName: null,
        wilayahId: null,
        wilayah: null,
      },
    ];

    const { wilayahList, unassignedCabangs } = groupCabangByWilayah(sample);

    expect(wilayahList).toHaveLength(2);
    expect(wilayahList[0].name).toBe('WILAYAH ACEH');
    expect(wilayahList[0].cabangs).toHaveLength(1);
    expect(wilayahList[1].name).toBe('WILAYAH JAWA BARAT');
    expect(wilayahList[1].cabangs).toHaveLength(2);
    expect(unassignedCabangs).toHaveLength(1);
    expect(unassignedCabangs[0].id).toBe('cab-4');
  });
});
