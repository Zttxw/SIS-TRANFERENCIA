<?php

declare(strict_types=1);

namespace App\Modules\Acervo\Requests;

use App\Support\Http\AnexoFormRequest;

/**
 * Serie física (Anexo 03-A). Las series digitales (Anexo 03-B) se precargan
 * del SGD y no se registran por esta vía.
 */
class GuardarAcervoRequest extends AnexoFormRequest
{
    protected function prepareForValidation(): void
    {
        if ($this->has('folios') && is_scalar($this->input('folios'))) {
            $folios = trim((string) $this->input('folios'));
            $this->merge([
                'folios' => preg_replace('/\s*-\s*/', ' - ', $folios),
            ]);
        }
    }

    public function rules(): array
    {
        return [
            'dependencia_id' => ['required', 'integer', 'exists:dependencias,id,es_centro_costo,1'],
            'serie_documental' => ['required', 'string', 'max:255'],
            'anio' => ['required', 'integer', 'min:1990', 'max:2100'],
            'folios' => [
                'required',
                'string',
                'max:50',
                'regex:/^\d{1,10}(?: - \d{1,10})?$/',
                function (string $attribute, mixed $value, \Closure $fail): void {
                    $limites = array_map('intval', explode(' - ', (string) $value));
                    $inicio = $limites[0];
                    $fin = $limites[1] ?? $inicio;

                    if ($inicio < 1 || $fin < 1 || $inicio > 2147483647 || $fin > 2147483647) {
                        $fail('Los folios deben ser números positivos válidos.');
                    } elseif ($fin < $inicio) {
                        $fail('El folio final no puede ser menor que el folio inicial.');
                    }
                },
            ],
            'unidad_conservacion' => ['required', 'string', 'max:100'],
            'ubicacion' => ['required', 'string', 'max:255'],
        ];
    }

    public function messages(): array
    {
        return [
            'folios.regex' => 'Ingrese una cantidad o un rango de folios válido, por ejemplo: 458 o 0000000124 - 0000000365.',
        ];
    }
}
