// Health Expert Core Logic

document.addEventListener('DOMContentLoaded', () => {
    const fileInput = document.getElementById('fileInput');
    const dropZone = document.getElementById('dropZone');
    const parsingLoader = document.getElementById('parsingLoader');
    const resultsSection = document.getElementById('results');
    const downloadBtn = document.getElementById('downloadBtn');

    // Trigger file input
    dropZone.addEventListener('click', () => fileInput.click());

    // Handle Drag & Drop
    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.style.borderColor = 'var(--primary)';
    });

    dropZone.addEventListener('dragleave', () => {
        dropZone.style.borderColor = 'var(--glass-border)';
    });

    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        const files = e.dataTransfer.files;
        if (files.length > 0) {
            storeAndPreviewImage(files[0]);
            handleFile(files[0]);
        }
    });

    fileInput.addEventListener('change', (e) => {
        if (e.target.files.length > 0) {
            const file = e.target.files[0];
            storeAndPreviewImage(file);
            handleFile(file);
        }
    });

    // Store the uploaded image for preview
    let uploadedImageData = null;

    function storeAndPreviewImage(file) {
        const reader = new FileReader();
        reader.onload = (e) => {
            uploadedImageData = e.target.result;
        };
        reader.readAsDataURL(file);
    }

    // Skip Button Logic
    const skipBtn = document.getElementById('skipBtn');
    if (skipBtn) {
        skipBtn.addEventListener('click', () => {
            // Force manual entry mode immediately
            finishProcessing({}, "手動輸入");
        });
    }

    // Manual Input Button (skip OCR entirely)
    const manualInputBtn = document.getElementById('manualInputBtn');
    if (manualInputBtn) {
        manualInputBtn.addEventListener('click', () => {
            // Hide upload area, show results directly
            dropZone.classList.add('hidden');
            finishProcessing({}, "手動輸入");
        });
    }

    async function handleFile(file) {
        // Show loader
        parsingLoader.classList.remove('hidden');
        dropZone.classList.add('hidden');
        const processingText = parsingLoader.querySelector('p');
        processingText.innerText = "正在初始化 AI 引擎...";

        // Store partial OCR result in case of timeout
        let partialOcrResult = "";

        // Timeout race - extended to 5 minutes for Chinese language pack
        let timer = null;
        const timeoutPromise = new Promise((resolve, reject) => {
            timer = setTimeout(() => {
                reject(new Error("Timeout"));
            }, 300000); // 5 minutes timeout for Chinese OCR
        });

        try {
            // Processing logic
            const ocrPromise = performOCR(file, (status, partialText) => {
                processingText.innerText = status;
                if (partialText) {
                    partialOcrResult = partialText;
                }
            });

            // Race between OCR and Timeout
            const text = await Promise.race([ocrPromise, timeoutPromise]);
            clearTimeout(timer);

            console.log("OCR Success, raw text:", text);

            // Parse the OCR text
            const parsedData = parseInBodyData(text);
            console.log("Parsed data:", parsedData);

            // Check if we got any meaningful data
            const hasData = parsedData.weight > 0 || parsedData.pbf > 0 || parsedData.bmr > 0;

            if (hasData) {
                alert(`✅ 辨識成功！\n\n讀取到的數值：\n體重：${parsedData.weight || '未偵測'} kg\n骨骼肌重：${parsedData.skeletalMuscle || '未偵測'} kg\n體脂肪重：${parsedData.bodyFatMass || '未偵測'} kg\n體脂肪率：${parsedData.pbf || '未偵測'}%\n基礎代謝率：${parsedData.bmr || '未偵測'} kcal\n\n如有錯誤請手動修正。`);
            } else {
                alert(`⚠️ 辨識完成但未找到數據\n\n原始文字：${text.substring(0, 200)}...\n\n請手動輸入數值。`);
            }

            finishProcessing(parsedData, "解析完成");

        } catch (error) {
            clearTimeout(timer);
            console.error("OCR Error details:", error);

            // Build detailed error message
            let errorTitle = "❌ 辨識失敗";
            let errorReason = "";
            let errorSuggestion = "";

            if (error.message === "Timeout") {
                errorReason = "原因：處理時間超過 5 分鐘\n可能是網路速度較慢或語言包下載中斷。";
                errorSuggestion = "建議：請直接手動輸入數值，或檢查網路連線後重試。";

                // Try to use partial results if available
                if (partialOcrResult && partialOcrResult.length > 0) {
                    console.log("Trying partial OCR result:", partialOcrResult);
                    const partialData = parseInBodyData(partialOcrResult);
                    if (partialData.weight > 0 || partialData.pbf > 0) {
                        alert(`⚠️ 辨識超時，但有部分結果\n\n讀取到：\n體重：${partialData.weight || '未偵測'} kg\n體脂率：${partialData.pbf || '未偵測'}%\n\n請檢查並修正數值。`);
                        finishProcessing(partialData, "部分結果");
                        return;
                    }
                }
            } else if (error.message && error.message.includes('network')) {
                errorReason = "原因：網路連線錯誤\n無法下載 OCR 語言包。";
                errorSuggestion = "建議：請檢查網路連線。";
            } else if (error.message && error.message.includes('blob')) {
                errorReason = "原因：圖片處理失敗\n可能是圖片格式不支援。";
                errorSuggestion = "建議：請使用 JPG 或 PNG 格式的圖片。";
            } else if (error.message && error.message.includes('lang')) {
                errorReason = "原因：語言包載入失敗\n無法載入中文辨識引擎。";
                errorSuggestion = "建議：請檢查網路連線或稍後重試。";
            } else {
                errorReason = `原因：${error.message || '未知錯誤'}\n${error.stack ? error.stack.substring(0, 200) : ''}`;
                errorSuggestion = "建議：請直接手動輸入數值。";
            }

            const fullError = `${errorTitle}\n\n${errorReason}\n\n${errorSuggestion}`;
            console.log("Error message:", fullError);
            alert(fullError);

            finishProcessing({}, "手動輸入");
        }
    }

    // Extracted helper to finish up
    function finishProcessing(data, reason) {
        // Generate full report based on extracted (or default/empty) data
        const finalData = generateReport(data);

        // Populate results
        renderResults(finalData);

        // Show results
        parsingLoader.classList.add('hidden');
        resultsSection.classList.remove('hidden');

        // Show uploaded image preview if available
        const imagePreviewCard = document.getElementById('imagePreviewCard');
        const uploadedImagePreview = document.getElementById('uploadedImagePreview');
        if (uploadedImageData && imagePreviewCard && uploadedImagePreview) {
            uploadedImagePreview.src = uploadedImageData;
            imagePreviewCard.style.display = 'block';
        }

        // Re-initialize icons if new HTML inserted
        if (window.lucide) lucide.createIcons();

        resultsSection.scrollIntoView({ behavior: 'smooth' });
    }

    async function performOCR(file, progressCallback) {
        try {
            progressCallback("正在初始化 OCR 引擎...");

            const worker = await Tesseract.createWorker({
                logger: m => {
                    if (m.status === 'recognizing text') {
                        progressCallback(`辨識中 ${Math.round(m.progress * 100)}%`);
                    } else if (m.status === 'loading tesseract core') {
                        progressCallback("載入 OCR 核心...");
                    } else if (m.status.includes('lang')) {
                        progressCallback("下載中文語言包（首次約需1分鐘）...");
                    }
                    console.log(m);
                }
            });

            progressCallback("準備圖片...");

            // Try to preprocess, fallback to original if fails
            let imageToProcess = file;
            try {
                imageToProcess = await preprocessImageSimple(file);
                console.log("Image preprocessed successfully");
            } catch (prepError) {
                console.warn("Preprocessing failed, using original image:", prepError);
                imageToProcess = file;
            }

            // Load Chinese Traditional for InBody reports
            progressCallback("載入中文語言包（請稍候）...");
            await worker.loadLanguage('chi_tra+eng');
            await worker.initialize('chi_tra+eng');

            progressCallback("開始辨識文字...");
            const { data: { text } } = await worker.recognize(imageToProcess);
            await worker.terminate();

            console.log("OCR completed successfully");
            console.log("Raw OCR text:", text);
            return text;
        } catch (error) {
            console.error("OCR Error:", error);
            throw error;
        }
    }

    // Simplified image preprocessing
    async function preprocessImageSimple(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();

            reader.onload = (e) => {
                const img = new Image();

                img.onload = () => {
                    try {
                        const canvas = document.createElement('canvas');
                        const ctx = canvas.getContext('2d');

                        // Scale up for better recognition
                        const scale = 1.5;
                        canvas.width = img.width * scale;
                        canvas.height = img.height * scale;

                        ctx.imageSmoothingEnabled = false;
                        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

                        // Get image data for processing
                        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                        const data = imageData.data;

                        // Increase contrast for better text recognition
                        for (let i = 0; i < data.length; i += 4) {
                            const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
                            // Higher threshold for InBody reports (mostly black text on white)
                            const threshold = 160;
                            const value = gray > threshold ? 255 : 0;
                            data[i] = data[i + 1] = data[i + 2] = value;
                        }

                        ctx.putImageData(imageData, 0, 0);

                        canvas.toBlob((blob) => {
                            if (blob) {
                                resolve(blob);
                            } else {
                                reject(new Error("Failed to create blob"));
                            }
                        }, 'image/png', 1.0);

                    } catch (canvasError) {
                        reject(canvasError);
                    }
                };

                img.onerror = () => reject(new Error("Failed to load image"));
                img.src = e.target.result;
            };

            reader.onerror = () => reject(new Error("Failed to read file"));
            reader.readAsDataURL(file);
        });
    }

    function parseInBodyData(text) {
        console.log("Parsing text:", text);

        // Normalize text
        const normalizedText = text.replace(/\s+/g, ' ').trim();
        console.log("Normalized:", normalizedText);

        // Extract all numbers with decimals
        const allNumbers = normalizedText.match(/\d+\.?\d*/g);
        console.log("All numbers found:", allNumbers);

        // InBody-specific parsing with Chinese keywords
        const parseValue = (keywords, context = '') => {
            for (let keyword of keywords) {
                // Pattern: Chinese keyword followed by number
                // e.g. "體重 56.2" or "體重(kg) 56.2"
                const patterns = [
                    new RegExp(`${keyword}[^0-9]*?([0-9]+\\.?[0-9]*)`, 'i'),
                    new RegExp(`${keyword}.{0,15}?([0-9]+\\.[0-9]+)`, 'i'),
                    new RegExp(`([0-9]+\\.[0-9]+).{0,5}?${keyword}`, 'i')
                ];

                for (let regex of patterns) {
                    const match = normalizedText.match(regex);
                    if (match && match[1]) {
                        const value = parseFloat(match[1]);
                        // Sanity checks
                        if (context === 'weight' && value > 30 && value < 200) {
                            console.log(`Found ${keyword} (weight): ${value}`);
                            return value;
                        } else if (context === 'percentage' && value > 5 && value < 70) {
                            console.log(`Found ${keyword} (percentage): ${value}`);
                            return value;
                        } else if (context === 'bmr' && value > 800 && value < 3000) {
                            console.log(`Found ${keyword} (bmr): ${value}`);
                            return value;
                        } else if (!context && value > 0) {
                            console.log(`Found ${keyword}: ${value}`);
                            return value;
                        }
                    }
                }
            }
            return null;
        };

        // Parse with Chinese and English keywords
        const result = {
            weight: parseValue(['體重', '體重\\(kg\\)', 'Weight', 'kg\\)'], 'weight') || 0,
            skeletalMuscle: parseValue(['骨骼肌重', '骨骼肌', 'Skeletal', 'SMM'], 'weight') || 0,
            bodyFatMass: parseValue(['體脂肪重', '體脂肪量', 'Body Fat Mass', 'BFM'], 'weight') || 0,
            pbf: parseValue(['體脂肪率', '體脂率', 'PBF', '%\\)'], 'percentage') || 0,
            bmr: parseValue(['基礎代謝率', '基礎代謝', 'BMR', 'kcal'], 'bmr') || 0
        };

        console.log("Parsed result:", result);
        return result;
    }

    function generateReport(data) {
        // Fallback default values if 0
        const d = {
            weight: data.weight || 60,
            skeletalMuscle: data.skeletalMuscle || 25,
            bodyFatMass: data.bodyFatMass || 15,
            pbf: data.pbf || 25,
            bmr: data.bmr || 1400
        };

        const pbfStatus = d.pbf > 25 ? '偏高' : (d.pbf < 10 ? '偏低' : '正常');
        const muscleStatus = d.skeletalMuscle < (d.weight * 0.4) ? '需提升' : '優良';

        // Only show "Warning" status if we defaulted to "0" originally, but here we used fallback.
        // Let's rely on user editing.

        return {
            stats: [
                { id: 'weight', label: '體重 (Weight)', value: d.weight, unit: 'kg', status: '測量值' },
                { id: 'muscle', label: '骨骼肌重 (Skeletal Muscle)', value: d.skeletalMuscle, unit: 'kg', status: muscleStatus },
                { id: 'fat', label: '體脂肪重 (Body Fat)', value: d.bodyFatMass, unit: 'kg', status: '測量值' },
                { id: 'pbf', label: '體脂率 (PBF)', value: d.pbf, unit: '%', status: pbfStatus },
                { id: 'bmr', label: '基礎代謝率 (BMR)', value: d.bmr, unit: 'kcal', status: '-' }
            ],
            advice: `根據數據（體脂率 ${d.pbf}%），重點建議：${pbfStatus === '偏高' ? '執行熱量赤字飲食（-300kcal/日）並增加有氧頻率' : '維持熱量平衡並專注重訓強度'}。`,
            diet: [
                { day: '週一 (低碳)', task: '雞胸肉沙拉 + 無糖豆漿 | 晚餐：蒸魚 + 花椰菜' },
                { day: '週二 (中碳)', task: '糙米飯 + 滷雞腿 (去皮) | 晚餐：豆腐鍋' },
                { day: '週三 (低碳)', task: '水煮蛋 x2 + 燕麥 | 晚餐：牛排沙拉' },
                { day: '週四 (中碳)', task: '地瓜 + 鮪魚三明治 | 晚餐：炒蝦仁 + 菠菜' },
                { day: '週五 (平衡)', task: '希臘優格 + 堅果 | 晚餐：烤鮭魚 + 藜麥' },
                { day: '週六 (熱量補充)', task: '適量義大利麵 (白醬少許) | 晚餐：火鍋 (避開加工料)' },
                { day: '週日 (清淡)', task: '大份量蔬菜湯 + 水果 | 晚餐：舒肥雞胸' }
            ],
            workout: [
                { day: '週一 (胸+三頭)', task: '臥推 4x10, 夾胸 3x12, 三頭下壓 3x15' },
                { day: '週二 (背+二頭)', task: '引體向上/滑輪下拉 4x10, 划船 4x10, 二頭彎舉' },
                { day: '週三 (有氧)', task: '慢跑 30min (心率130-140) 或 游泳 1km' },
                { day: '週四 (腿+肩)', task: '深蹲 4x10, 腿推 4x12, 肩推 4x10, 側平舉' },
                { day: '週五 (核心+有氧)', task: '棒式 3組, 捲腹 3x20, 腳踏車 20min' },
                { day: '週六 (全身循環)', task: '波比跳, 壺鈴擺盪, 戰繩 (HIIT 20min)' },
                { day: '週日 (休息)', task: '筋膜放鬆, 瑜珈伸展' }
            ]
        };
    }

    function renderResults(data) {
        // Render Stats with EDITABLE fields
        const dataSummary = document.getElementById('dataSummary');

        // Add a small note about editing
        if (!document.getElementById('edit-note')) {
            const note = document.createElement('small');
            note.id = 'edit-note';
            note.style.color = 'var(--secondary)';
            note.style.display = 'block';
            note.style.marginBottom = '1rem';
            note.innerText = '* 點擊數值可手動修正';
            dataSummary.parentElement.insertBefore(note, dataSummary);
        }

        dataSummary.innerHTML = data.stats.map(s => `
            <div class="data-item">
                <span>${s.label}</span>
                <div style="display: flex; align-items: center; gap: 0.5rem;">
                    <input type="number" value="${s.value}" step="0.1" 
                           class="editable-input" 
                           onchange="updateAdvice()"
                           data-id="${s.id}">
                    <small>${s.unit}</small>
                </div>
            </div>
        `).join('');

        // Render Advice
        document.getElementById('overallAdvice').innerText = data.advice;

        // Render Diet
        const dietList = document.getElementById('dietPlan');
        dietList.innerHTML = data.diet.map(d => `
            <div class="plan-day">
                <strong>${d.day}</strong>
                <p contenteditable="true" class="editable-text">${d.task}</p>
            </div>
        `).join('');

        // Render Workout
        const workoutList = document.getElementById('workoutPlan');
        workoutList.innerHTML = data.workout.map(w => `
            <div class="plan-day">
                <strong>${w.day}</strong>
                <p contenteditable="true" class="editable-text">${w.task}</p>
            </div>
        `).join('');
    }

    // Global function to update advice dynamically if user changes numbers
    window.updateAdvice = function () {
        // Simple recalculation based on inputs (conceptual)
        const inputs = document.querySelectorAll('.editable-input');
        let weight = 60, pbf = 20;

        inputs.forEach(input => {
            if (input.dataset.id === 'weight') weight = parseFloat(input.value);
            if (input.dataset.id === 'pbf') pbf = parseFloat(input.value);
        });

        const newAdvice = `根據修正後的數據（體脂率 ${pbf}%），建議維持蛋白質攝取約 ${Math.round(weight * 1.6)}g/日。持續調整運動強度以達成目標。`;
        document.getElementById('overallAdvice').innerText = newAdvice;
    };

    // PNG Download logic
    downloadBtn.addEventListener('click', async () => {
        const captureArea = document.getElementById('captureArea');
        const originalDisplay = resultsSection.style.display;

        try {
            // Ensure the section is fully visible and rendered
            resultsSection.style.display = 'block';

            // Wait a moment for any animations to complete
            await new Promise(resolve => setTimeout(resolve, 500));

            // Temporarily remove animations for cleaner capture
            const cards = captureArea.querySelectorAll('.card');
            cards.forEach(card => {
                card.style.animation = 'none';
                card.style.opacity = '1';
            });

            const canvas = await html2canvas(captureArea, {
                backgroundColor: '#0f172a',
                scale: 2,
                useCORS: true,
                allowTaint: true,
                logging: true,
                width: captureArea.scrollWidth,
                height: captureArea.scrollHeight,
                windowWidth: captureArea.scrollWidth,
                windowHeight: captureArea.scrollHeight
            });

            // Restore animations
            cards.forEach((card, index) => {
                card.style.animation = '';
                card.style.opacity = '';
            });

            // Download
            const link = document.createElement('a');
            const timestamp = new Date().toISOString().slice(0, 10);
            link.download = `Health-Expert-Report-${timestamp}.png`;
            link.href = canvas.toDataURL('image/png');
            link.click();

            console.log('Download initiated successfully');
        } catch (error) {
            console.error('Download failed:', error);
            alert('下載失敗，請稍後再試。錯誤：' + error.message);
        } finally {
            resultsSection.style.display = originalDisplay;
        }
    });
});
