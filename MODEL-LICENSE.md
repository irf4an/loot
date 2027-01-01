# Loot local search model

`assets/potion.bin` is a modified subset of [minishlab/potion-multilingual-128M](https://huggingface.co/minishlab/potion-multilingual-128M/tree/73908c3438cf03b6a01bcb9611d62b23d0726f08), released by [MinishLab](https://github.com/MinishLab/model2vec) under the MIT license. Loot retains lowercase Latin vocabulary and quantizes each embedding to four bits per component with its own scale.

MIT License

Copyright (c) 2024 Thomas van Dongen

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## On-device OCR

The files in `assets/ocr/` include the unmodified LSTM JavaScript and WebAssembly build of [Tesseract.js Core 7.0.0](https://github.com/naptha/tesseract.js-core) and its [Apache 2.0 license](assets/ocr/LICENSE). The compressed Indonesian and English language files are the `4.0.0_best_int` builds from [naptha/tessdata](https://github.com/naptha/tessdata), distributed in `@tesseract.js-data/ind` and `@tesseract.js-data/eng` 1.0.0. The [Tesseract language data](https://github.com/tesseract-ocr/tessdata) is licensed under Apache 2.0.

## Local image classification

Loot bundles [Google MobileNet V1 0.75 224 classification, version 1](https://tfhub.dev/google/imagenet/mobilenet_v1_075_224/classification/1) as a TensorFlow.js graph and three weight shards. The browser runtime is [TensorFlow.js 4.22.0](https://github.com/tensorflow/tfjs). The English class names in `assets/vision/labels.json` use the first name from each label in [TensorFlow.js MobileNet 2.1.1](https://github.com/tensorflow/tfjs-models/tree/master/mobilenet). Loot adds Indonesian search terms separately. The model and libraries use the [Apache License 2.0](assets/ocr/LICENSE).
